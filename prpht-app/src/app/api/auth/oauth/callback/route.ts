/**
 * Generic OAuth callback endpoint
 * Exchanges authorization code for tokens and stores them
 * Works with any OAuth 2.0 provider
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth';
import { verifyOAuthState } from '@/lib/oauth-state';
import { getOAuthConfig } from '@/lib/integrations/metadata-resolver';
import { resolveOAuthClient } from '@/lib/integrations/oauth-clients';
import { encryptCredential, decryptCredential } from '@/lib/crypto';
import { randomUUID } from 'crypto';

// Helper to extract value from nested object using dot notation
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce((current: unknown, key) => {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

export async function GET(request: NextRequest) {
  // Get baseUrl from environment or derive from request (same logic as initiation)
  let baseUrl = process.env.NEXTAUTH_URL;
  
  if (!baseUrl) {
    const requestUrl = new URL(request.url);
    const protocol = requestUrl.hostname !== 'localhost' ? 'https' : requestUrl.protocol.replace(':', '');
    baseUrl = `${protocol}://${requestUrl.host}`;
  }
  
  if (!baseUrl) {
    baseUrl = 'http://localhost:3000';
  }
  
  // Ensure no trailing slash and HTTPS in production
  baseUrl = baseUrl.replace(/\/$/, '');
  if (!baseUrl.includes('localhost') && !baseUrl.startsWith('https://')) {
    baseUrl = baseUrl.replace(/^http:\/\//, 'https://');
  }
  
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');

    // Handle OAuth errors
    if (error) {
      console.error('[OAuth Callback] OAuth error from provider:', error, errorDescription);
      console.error('[OAuth Callback] Full callback URL:', request.url);
      // Check if it's a redirect_uri_mismatch - log the received redirect_uri
      const receivedRedirectUri = searchParams.get('redirect_uri');
      if (receivedRedirectUri) {
        console.error('[OAuth Callback] Received redirect_uri from provider:', receivedRedirectUri);
      }
      return NextResponse.redirect(
        `${baseUrl}/integrations?error=${encodeURIComponent(errorDescription || error)}`
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        `${baseUrl}/integrations?error=missing_params`
      );
    }

    // Only accept a state this server signed, returned to the user who started it.
    // Otherwise a forwarded link could connect one person's account for another.
    const stateData = await verifyOAuthState('web', state);
    const session = await getSession(request);
    if (!stateData || session?.user?.id !== stateData.userId) {
      return NextResponse.redirect(`${baseUrl}/integrations?error=invalid_state`);
    }

    const { integrationId, environmentId, userId } = stateData;

    // The integration must still belong to a workspace this user is in
    const integration = await prisma.integrationAccount.findFirst({
      where: { id: integrationId, workspace: { memberships: { some: { userId } } } },
      select: { workspaceId: true, provider: true, providerId: true, oauthMetadata: true },
    });
    const environment = integration && await prisma.environment.findFirst({
      where: { id: environmentId, workspaceId: integration.workspaceId },
      select: { id: true },
    });

    if (!integration || !environment) {
      return NextResponse.redirect(`${baseUrl}/integrations?error=integration_not_found`);
    }

    // Endpoints and credentials come from the server, never from the request
    const oauthConfig = await getOAuthConfig(integration);
    const client = oauthConfig && resolveOAuthClient(oauthConfig);

    if (!oauthConfig || !client) {
      return NextResponse.redirect(
        `${baseUrl}/integrations/${integrationId}?error=credentials_not_configured`
      );
    }

    const { tokenEndpoint, userInfoEndpoint, userEmailPath } = oauthConfig;
    const { clientId, clientSecret } = client;

    // Build callback URL (same as in initiation)
    const redirectUri = `${baseUrl}/api/auth/oauth/callback`;

    // Exchange code for tokens
    // Most OAuth providers accept application/x-www-form-urlencoded
    // But some (like Notion) require application/json
    let tokenResponse = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });

    // If form-urlencoded fails, try JSON (for providers like Notion)
    if (!tokenResponse.ok) {
      const firstTryError = await tokenResponse.text();
      console.log('Form-urlencoded failed, trying JSON:', firstTryError);
      
      tokenResponse = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }),
      });
    }

    // GitHub returns tokens as form-urlencoded by default, request JSON
    const contentType = tokenResponse.headers.get('content-type') || '';
    let tokenData: Record<string, unknown>;
    
    if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('text/html')) {
      const text = await tokenResponse.text();
      tokenData = Object.fromEntries(new URLSearchParams(text));
    } else {
      tokenData = await tokenResponse.json();
    }

    if (!tokenResponse.ok || tokenData.error) {
      console.error('Token exchange failed:', tokenData);
      const errorMsg = String(tokenData.error_description || tokenData.error || 'token_exchange_failed');
      return NextResponse.redirect(
        `${baseUrl}/integrations/${integrationId}?error=${encodeURIComponent(errorMsg)}`
      );
    }

    const accessToken = tokenData.access_token as string;
    const refreshToken = tokenData.refresh_token as string | undefined;
    const expiresIn = tokenData.expires_in as number | undefined;

    // Debug: Log what we received (without full token values)
    console.log('[OAuth Callback] Token exchange successful');
    console.log('[OAuth Callback] Access token received:', !!accessToken, accessToken ? `(${accessToken.length} chars)` : '');
    console.log('[OAuth Callback] Refresh token received:', !!refreshToken);
    console.log('[OAuth Callback] Expires in:', expiresIn);
    console.log('[OAuth Callback] Token data keys:', Object.keys(tokenData));

    // Get user info if endpoint is provided
    let userEmail = '';
    let userName = '';
    
    if (userInfoEndpoint && accessToken) {
      try {
        const userInfoResponse = await fetch(userInfoEndpoint, {
          headers: { 
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        });
        
        if (userInfoResponse.ok) {
          const userInfo = await userInfoResponse.json();
          
          // Extract email using path or common locations
          if (userEmailPath) {
            userEmail = String(getNestedValue(userInfo, userEmailPath) || '');
          }
          
          // Fallback to common email field names
          if (!userEmail) {
            userEmail = userInfo.email || userInfo.mail || userInfo.user?.email || '';
          }
          
          // Try to get name too
          userName = userInfo.name || userInfo.displayName || userInfo.user?.name || '';
        }
      } catch (e) {
        console.warn('Failed to fetch user info:', e);
        // Non-fatal - continue without email
      }
    }

    // Check for existing credentials to merge with
    let existingCreds: Record<string, unknown> = {};
    const existingCredential = await prisma.integrationCredential.findUnique({
      where: {
        integrationAccountId_environmentId: {
          integrationAccountId: integrationId,
          environmentId,
        },
      },
    });

    if (existingCredential?.credentialsRef) {
      try {
        const decrypted = decryptCredential(existingCredential.credentialsRef);
        existingCreds = JSON.parse(decrypted);
      } catch {
        // Ignore decryption errors
      }
    }

    // Build credentials object
    // Store everything needed for token refresh and API calls
    const credentials: Record<string, unknown> = {
      ...existingCreds,
      // OAuth tokens
      access_token: accessToken,
      refresh_token: refreshToken || existingCreds.refresh_token, // Keep existing if not provided
      // Client credentials (needed for refresh)
      client_id: clientId,
      client_secret: clientSecret,
      // Metadata
      connected_email: userEmail || existingCreds.connected_email,
      connected_name: userName || existingCreds.connected_name,
      connected_at: new Date().toISOString(),
      // Store provider-specific data
      provider: integration.provider,
      token_endpoint: tokenEndpoint, // Needed for refresh
    };

    // Add any extra token data (like workspace_id for Slack, instance_url for Salesforce)
    const standardFields = ['access_token', 'refresh_token', 'expires_in', 'token_type', 'scope'];
    Object.entries(tokenData).forEach(([key, value]) => {
      if (!standardFields.includes(key) && value) {
        credentials[key] = value;
      }
    });

    // Debug: Log what we're storing
    console.log('[OAuth Callback] Storing credentials with keys:', Object.keys(credentials));
    console.log('[OAuth Callback] Access token in credentials:', !!credentials.access_token);
    console.log('[OAuth Callback] Refresh token in credentials:', !!credentials.refresh_token);
    console.log('[OAuth Callback] Client ID in credentials:', !!credentials.client_id);
    console.log('[OAuth Callback] Token endpoint in credentials:', credentials.token_endpoint);

    const encryptedCredentials = encryptCredential(JSON.stringify(credentials));

    // Upsert credential
    await prisma.integrationCredential.upsert({
      where: {
        integrationAccountId_environmentId: {
          integrationAccountId: integrationId,
          environmentId,
        },
      },
      update: {
        credentialsRef: encryptedCredentials,
        connectionMethod: 'oauth',
        status: 'active',
        externalAccountId: userEmail || userName || undefined,
        lastVerifiedAt: new Date(),
        lastTestResult: 'success',
        lastTestError: null,
        expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null,
      },
      create: {
        id: randomUUID(),
        integrationAccountId: integrationId,
        environmentId,
        workspaceId: integration.workspaceId,
        credentialsRef: encryptedCredentials,
        connectionMethod: 'oauth',
        status: 'active',
        externalAccountId: userEmail || userName || undefined,
        lastVerifiedAt: new Date(),
        lastTestResult: 'success',
      },
    });

    // Redirect back to integration page with success
    const successParams = new URLSearchParams({ connected: 'true' });
    if (userEmail) successParams.set('email', userEmail);
    
    return NextResponse.redirect(
      `${baseUrl}/integrations/${integrationId}?${successParams.toString()}`
    );
  } catch (error) {
    console.error('OAuth callback error:', error);
    return NextResponse.redirect(`${baseUrl}/integrations?error=callback_failed`);
  }
}

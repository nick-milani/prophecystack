/**
 * Mobile OAuth callback endpoint
 * Similar to web callback but redirects to app deep link
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { verifyOAuthState } from '@/lib/oauth-state';
import { getOAuthConfig } from '@/lib/integrations/metadata-resolver';
import { resolveOAuthClient } from '@/lib/integrations/oauth-clients';
import { encryptCredential } from '@/lib/crypto';
import { randomUUID } from 'crypto';

// Helper to extract value from nested object
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce((current: unknown, key) => {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');

    // Handle OAuth errors - redirect to app with error
    if (error) {
      console.error('OAuth error:', error, errorDescription);
      const errorUrl = `psapp://oauth/error?error=${encodeURIComponent(errorDescription || error)}`;
      return NextResponse.redirect(errorUrl);
    }

    if (!code || !state) {
      return NextResponse.redirect('psapp://oauth/error?error=missing_params');
    }

    // Only accept a state this server signed
    const stateData = await verifyOAuthState('mobile', state);
    if (!stateData) {
      return NextResponse.redirect('psapp://oauth/error?error=invalid_state');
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
      return NextResponse.redirect('psapp://oauth/error?error=integration_not_found');
    }

    // Endpoints and credentials come from the server, never from the request
    const oauthConfig = await getOAuthConfig(integration);
    const client = oauthConfig && resolveOAuthClient(oauthConfig);

    if (!oauthConfig || !client) {
      return NextResponse.redirect('psapp://oauth/error?error=credentials_not_configured');
    }

    const { tokenEndpoint, userInfoEndpoint, userEmailPath } = oauthConfig;
    const { clientId, clientSecret } = client;

    // Build callback URL (must match what was sent in the OAuth request)
    // Use NEXTAUTH_URL if set, otherwise derive from request
    let baseUrl = process.env.NEXTAUTH_URL;
    
    // If NEXTAUTH_URL not set, try to derive from request
    if (!baseUrl) {
      const requestUrl = new URL(request.url);
      // In production, always use HTTPS
      const protocol = requestUrl.hostname !== 'localhost' ? 'https' : requestUrl.protocol.replace(':', '');
      baseUrl = `${protocol}://${requestUrl.host}`;
    }
    
    // Fallback to localhost only if we really can't determine it
    if (!baseUrl) {
      baseUrl = 'http://localhost:3000';
    }
    
    // Ensure no trailing slash
    baseUrl = baseUrl.replace(/\/$/, '');
    
    // Ensure HTTPS in production (unless localhost)
    if (!baseUrl.includes('localhost') && !baseUrl.startsWith('https://')) {
      baseUrl = baseUrl.replace(/^http:\/\//, 'https://');
    }
    
    const redirectUri = `${baseUrl}/api/mobile/oauth/callback`;
    
    console.log('[Mobile OAuth Callback] Redirect URI:', redirectUri);

    // Exchange code for tokens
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

    // Try JSON if form-urlencoded fails
    if (!tokenResponse.ok) {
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
      return NextResponse.redirect(`psapp://oauth/error?error=${encodeURIComponent(errorMsg)}`);
    }

    const accessToken = tokenData.access_token as string;
    const refreshToken = tokenData.refresh_token as string | undefined;
    const expiresIn = tokenData.expires_in as number | undefined;

    // Get user info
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
          
          if (userEmailPath) {
            userEmail = String(getNestedValue(userInfo, userEmailPath) || '');
          }
          
          if (!userEmail) {
            userEmail = userInfo.email || userInfo.mail || userInfo.user?.email || '';
          }
          
          userName = userInfo.name || userInfo.displayName || userInfo.user?.name || '';
        }
      } catch (e) {
        console.warn('Failed to fetch user info:', e);
      }
    }

    // Build credentials
    const credentials: Record<string, unknown> = {
      access_token: accessToken,
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      connected_email: userEmail,
      connected_name: userName,
      connected_at: new Date().toISOString(),
      provider: integration.provider,
      token_endpoint: tokenEndpoint,
      source: 'mobile_app',
    };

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

    // Redirect back to app with success
    const successUrl = new URL('psapp://oauth/callback');
    successUrl.searchParams.set('provider', integration.provider);
    if (userEmail) successUrl.searchParams.set('email', userEmail);
    successUrl.searchParams.set('integrationId', integrationId);
    
    return NextResponse.redirect(successUrl.toString());
  } catch (error) {
    console.error('OAuth callback error:', error);
    return NextResponse.redirect('psapp://oauth/error?error=callback_failed');
  }
}


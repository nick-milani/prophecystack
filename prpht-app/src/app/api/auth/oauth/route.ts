/**
 * Generic OAuth initiation endpoint
 * Reads OAuth configuration from IntegrationProvider table (database)
 * Falls back to integration's oauthMetadata if no provider record exists
 * Works with any OAuth 2.0 provider
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { OAuthConfig } from '@/lib/types/integration';
import { createOAuthState } from '@/lib/oauth-state';
import { resolveOAuthClient } from '@/lib/integrations/oauth-clients';

/**
 * Get OAuth config for a provider
 * Priority:
 * 1. IntegrationProvider record in database (dynamic, created by agent or seeded)
 * 2. Integration's oauthMetadata field (custom per-workspace config)
 */
// Use account-first priority helper from metadata-resolver
async function getOAuthConfigForIntegration(integration: { oauthMetadata: unknown; providerId: string | null; provider?: string }): Promise<OAuthConfig | null> {
  const { getOAuthConfig } = await import('@/lib/integrations/metadata-resolver');
  return getOAuthConfig(integration);
}

export async function GET(request: NextRequest) {
  // Try to get baseUrl from environment, or derive from request URL
  // This ensures we use the correct domain even if NEXTAUTH_URL isn't set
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
  
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.redirect(`${baseUrl}/integrations?error=unauthorized`);
    }

    const { searchParams } = new URL(request.url);
    const integrationId = searchParams.get('integrationId');
    const environmentId = searchParams.get('environmentId');

    if (!integrationId || !environmentId) {
      return NextResponse.redirect(
        `${baseUrl}/integrations?error=missing_params`
      );
    }

    // Fetch integration with its OAuth metadata
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
    });

    if (!integration) {
      return NextResponse.redirect(`${baseUrl}/integrations?error=integration_not_found`);
    }

    // Get OAuth config - account-first priority (account metadata > provider metadata)
    const oauthConfig = await getOAuthConfigForIntegration(integration);

    if (!oauthConfig) {
      return NextResponse.redirect(
        `${baseUrl}/integrations/${integrationId}?error=oauth_not_configured`
      );
    }

    // Server credentials, only for known providers and their own token hosts
    const client = resolveOAuthClient(oauthConfig);

    if (!client) {
      return NextResponse.redirect(
        `${baseUrl}/integrations/${integrationId}?error=credentials_not_configured`
      );
    }

    const environment = await prisma.environment.findFirst({
      where: { id: environmentId, workspaceId: integration.workspaceId },
      select: { id: true },
    });

    if (!environment) {
      return NextResponse.redirect(`${baseUrl}/integrations/${integrationId}?error=environment_not_found`);
    }

    // Build callback URL
    const redirectUri = `${baseUrl}/api/auth/oauth/callback`;
    
    // Debug logging
    console.log('[OAuth Init] Redirect URI:', redirectUri);
    console.log('[OAuth Init] Base URL:', baseUrl);
    console.log('[OAuth Init] NEXTAUTH_URL env:', process.env.NEXTAUTH_URL);

    // Signed state: ids only, the callback looks everything else up itself
    const state = await createOAuthState('web', {
      integrationId,
      environmentId,
      userId: session.user.id,
    });

    // Build OAuth URL
    const authUrl = new URL(oauthConfig.authEndpoint);
    authUrl.searchParams.set('client_id', client.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('state', state);
    
    if (oauthConfig.scopes.length > 0) {
      authUrl.searchParams.set('scope', oauthConfig.scopes.join(' '));
    }

    // Add any additional auth params
    if (oauthConfig.authParams) {
      Object.entries(oauthConfig.authParams).forEach(([key, value]) => {
        authUrl.searchParams.set(key, value);
      });
    }

    // Debug: Log the final OAuth URL (without sensitive data)
    console.log('[OAuth Init] OAuth URL (sanitized):', authUrl.toString().replace(/client_secret=[^&]*/, 'client_secret=***'));
    console.log('[OAuth Init] Redirect URI in URL:', authUrl.searchParams.get('redirect_uri'));

    // Redirect to OAuth provider
    return NextResponse.redirect(authUrl.toString());
  } catch (error) {
    console.error('OAuth initiation error:', error);
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const integrationId = new URL(request.url).searchParams.get('integrationId');
    return NextResponse.redirect(
      `${baseUrl}/integrations${integrationId ? `/${integrationId}` : ''}?error=oauth_initiation_failed`
    );
  }
}

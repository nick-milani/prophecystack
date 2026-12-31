import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';
import { getOAuthConfig } from '@/lib/integrations/metadata-resolver';
import { createOAuthState } from '@/lib/oauth-state';
import { resolveOAuthClient } from '@/lib/integrations/oauth-clients';

const startOAuthSchema = z.object({
  provider: z.string(),
  integrationId: z.string().optional(), // Optional: use specific integration if provided
  environmentId: z.string().optional(), // Optional: use specific environment if provided
});

/**
 * POST /api/mobile/oauth/start
 * 
 * Initiates OAuth flow for mobile app.
 * Returns URL for ASWebAuthenticationSession to open.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { provider, integrationId, environmentId } = startOAuthSchema.parse(body);

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      include: { workspace: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 400 });
    }

    // Get or create integration
    let integration;
    if (integrationId) {
      // Use provided integration ID (verify it belongs to user's workspace)
      integration = await prisma.integrationAccount.findFirst({
        where: {
          id: integrationId,
          workspaceId: membership.workspaceId,
        },
      });
      
      if (!integration) {
        return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
      }
    } else {
      // Find or create integration for this provider
      integration = await prisma.integrationAccount.findFirst({
        where: {
          workspaceId: membership.workspaceId,
          provider: provider.toLowerCase(),
        },
      });

      if (!integration) {
        // Create new integration
        integration = await prisma.integrationAccount.create({
          data: {
            workspaceId: membership.workspaceId,
            provider: provider.toLowerCase(),
            displayName: `${provider} (Mobile)`,
            connectionMethod: 'oauth',
            description: `Connected via mobile app`,
          },
        });
      }
    }

    // Get environment
    let environment;
    if (environmentId) {
      // Use provided environment ID (verify it belongs to user's workspace)
      environment = await prisma.environment.findFirst({
        where: {
          id: environmentId,
          workspaceId: membership.workspaceId,
        },
      });
      
      if (!environment) {
        return NextResponse.json({ error: 'Environment not found' }, { status: 404 });
      }
    } else {
      // Get default environment
      environment = await prisma.environment.findFirst({
        where: { workspaceId: membership.workspaceId },
        orderBy: { sortOrder: 'asc' },
      });

      if (!environment) {
        return NextResponse.json({ error: 'No environment found' }, { status: 400 });
      }
    }

    // Get OAuth config - account-first priority (account metadata > provider metadata)
    const oauthConfig = await getOAuthConfig(integration);

    if (!oauthConfig) {
      return NextResponse.json(
        { error: `OAuth not supported for ${provider}. No OAuth config found in integration metadata or provider.` },
        { status: 400 }
      );
    }

    // Server credentials, only for known providers and their own token hosts
    const client = resolveOAuthClient(oauthConfig);

    if (!client) {
      return NextResponse.json(
        { error: 'OAuth not configured for this provider' },
        { status: 500 }
      );
    }

    // Build callback URL for mobile
    // Use NEXTAUTH_URL if set, otherwise derive from request
    let baseUrl = process.env.NEXTAUTH_URL;
    
    // If NEXTAUTH_URL not set, try to derive from request
    if (!baseUrl) {
      const requestUrl = new URL(req.url);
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
    
    console.log('[Mobile OAuth Start] Redirect URI:', redirectUri);

    // Signed state: ids only, the callback looks everything else up itself
    const state = await createOAuthState('mobile', {
      integrationId: integration.id,
      environmentId: environment.id,
      userId: auth.userId,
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

    if (oauthConfig.authParams) {
      Object.entries(oauthConfig.authParams).forEach(([key, value]) => {
        authUrl.searchParams.set(key, value);
      });
    }

    return NextResponse.json({
      authUrl: authUrl.toString(),
      integrationId: integration.id,
    });
  } catch (error) {
    console.error('OAuth start error:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request format' },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/mobile/integrations/[id]
 * Returns integration details for mobile app
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      select: { workspaceId: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Get integration with credentials
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: membership.workspaceId,
      },
      include: {
        credentials: {
          include: {
            environment: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Extract metadata from integration (stored by AI during setup via addIntegration tool)
    // The AI stores all discovered metadata including authFields, testConfig, oauthConfig, etc.
    const storedMetadata = (integration.oauthMetadata as any) || {};

    // Format response with all AI-discovered metadata
    return NextResponse.json({
      id: integration.id,
      name: integration.displayName,
      provider: integration.provider,
      description: integration.description || '',
      connectionMethod: integration.connectionMethod || 'api_key',
      metadata: {
        // Auth fields discovered by AI (e.g., for API key integrations: [{key: "api_key", label: "API Key", ...}])
        authFields: storedMetadata.authFields || [],
        // OAuth config discovered by AI (for OAuth integrations)
        oauthConfig: storedMetadata.oauthConfig || null,
        // Test config discovered by AI (how to validate credentials)
        testConfig: storedMetadata.testConfig || null,
        // URLs discovered by AI
        baseUrl: storedMetadata.baseUrl || null,
        docsUrl: storedMetadata.docsUrl || null,
        dashboardUrl: storedMetadata.dashboardUrl || null,
      },
      credentials: integration.credentials.map(cred => ({
        environmentId: cred.environmentId,
        environmentName: cred.environment.name,
        environmentSlug: cred.environment.slug,
        status: cred.status,
        lastVerifiedAt: cred.lastVerifiedAt,
        externalAccountId: cred.externalAccountId || null,
      })),
    });
  } catch (error) {
    console.error('Error fetching integration:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

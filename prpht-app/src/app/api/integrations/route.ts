import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { getProviderIcon, IntegrationMetadata } from '@/lib/types/integration';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:read') || await checkPermission(auth, 'api:integrations') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    // Check for workspaceId query param (for builder context)
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId');

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // If specific workspace requested, validate access and filter
    const filterWorkspaceIds = workspaceId && accessibleWorkspaceIds.includes(workspaceId)
      ? [workspaceId]
      : accessibleWorkspaceIds;

    const integrations = await prisma.integrationAccount.findMany({
      where: { workspaceId: { in: filterWorkspaceIds } },
      include: {
        workspace: { select: { slug: true } },
        credentials: {
          include: {
            environment: true,
          },
        },
      },
      orderBy: [
        { sortOrder: 'asc' },
        { createdAt: 'desc' },
      ],
    });

    // Get all environments for the filtered workspaces
    const allEnvironments = await prisma.environment.findMany({
      where: { workspaceId: { in: filterWorkspaceIds } },
      orderBy: { sortOrder: 'asc' },
    });

    // Group environments by workspace
    const envsByWorkspace = allEnvironments.reduce((acc, env) => {
      if (!acc[env.workspaceId]) acc[env.workspaceId] = [];
      acc[env.workspaceId].push(env);
      return acc;
    }, {} as Record<string, typeof allEnvironments>);

    // Transform to match frontend format
    const formatted = integrations.map((integration) => {
      // Build environments object from actual workspace environments
      const workspaceEnvs = envsByWorkspace[integration.workspaceId] || [];
      const environments: Record<string, string> = {};
      
      // Initialize all environments as not_configured
      for (const env of workspaceEnvs) {
        environments[env.slug] = 'not_configured';
      }
      
      // Update status based on credentials
      for (const cred of integration.credentials) {
        const envSlug = cred.environment.slug;
        environments[envSlug] = cred.status === 'active' ? 'connected' 
          : cred.status === 'expired' ? 'expired'
          : cred.status === 'invalid' ? 'error'
          : 'not_configured';
      }

      // Determine overall status
      const hasAnyActive = integration.credentials.some((c) => c.status === 'active');
      const overallStatus = hasAnyActive ? 'connected' : 'not_configured';

      // Extract dynamic metadata from oauthMetadata field (populated by AI or user)
      const storedMetadata = (integration.oauthMetadata as IntegrationMetadata) || {};
      
      // Get icon from stored metadata or fall back to helper
      const icon = storedMetadata.icon as string || getProviderIcon(integration.provider);

      return {
        id: integration.id,
        provider: integration.provider,
        name: integration.displayName,
        icon,
        description: integration.description || '',
        status: overallStatus,
        workspaceSlug: integration.workspace.slug,
        environments,
        credentials: integration.credentials.map((cred) => ({
          environment: cred.environment.slug,
          status: cred.status,
          lastTested: cred.lastVerifiedAt,
        })),
        // Include dynamic metadata (populated by AI during setup or user later)
        metadata: storedMetadata,
        createdAt: integration.createdAt,
      };
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error('Error fetching integrations:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}


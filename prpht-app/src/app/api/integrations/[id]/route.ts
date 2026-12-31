import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { getProviderIcon, IntegrationMetadata } from '@/lib/types/integration';

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, params: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params.params);
    const integrationId = resolvedParams.id;

    // Get user's workspaces for access check
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });
    const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: { in: workspaceIds },
      },
      include: {
        workspace: { select: { slug: true, name: true } },
        credentials: {
          include: {
            environment: { select: { slug: true, name: true } },
          },
        },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Extract dynamic metadata from oauthMetadata (populated by AI during setup or user later)
    const storedMetadata = (integration.oauthMetadata as IntegrationMetadata) || {};

    // Count prophecies that actually reference this integration
    // Check if steps mention the provider name in their code or metadata
    const propheciesUsingIntegration = await prisma.prophecy.findMany({
      where: { workspaceId: integration.workspaceId },
      select: {
        id: true,
        steps: {
          select: {
            code: true,
            metadata: true,
          },
        },
      },
    });
    
    const providerLower = integration.provider.toLowerCase();
    const propheciesCount = propheciesUsingIntegration.filter(prophecy => 
      prophecy.steps.some(step => {
        const codeMatch = step.code?.toLowerCase().includes(providerLower);
        const metadataStr = typeof step.metadata === 'string' ? step.metadata : JSON.stringify(step.metadata || {});
        const metadataMatch = metadataStr.toLowerCase().includes(providerLower);
        return codeMatch || metadataMatch;
      })
    ).length;

    // Build credential info with masked keys
    const credentials = integration.credentials.map((cred) => {
      // credentialsRef is a vault pointer, so we just show a masked placeholder
      const keyHint = cred.credentialsRef 
        ? `${cred.connectionMethod === 'oauth' ? 'oauth_' : 'sk_'}••••••••` 
        : undefined;

      return {
        environment: cred.environment.slug,
        environmentName: cred.environment.name,
        status: cred.status,
        lastTested: cred.lastVerifiedAt,
        keyHint,
      };
    });

    // Get all environments for this workspace
    const workspaceEnvs = await prisma.environment.findMany({
      where: { workspaceId: integration.workspaceId },
      orderBy: { sortOrder: 'asc' },
    });

    // Build environments status map from actual workspace environments
    const environments: Record<string, string> = {};
    for (const env of workspaceEnvs) {
      environments[env.slug] = 'not_configured';
    }
    credentials.forEach((cred) => {
      environments[cred.environment] = cred.status;
    });

    // Get icon from stored metadata or fall back to helper
    const icon = storedMetadata.icon as string || getProviderIcon(integration.provider);

    const response = {
      id: integration.id,
      name: integration.displayName,
      provider: integration.provider,
      description: integration.description || '',
      workspaceSlug: integration.workspace.slug,
      workspaceName: integration.workspace.name,
      status: integration.isActive ? 'connected' : 'disconnected',
      environments,
      credentials,
      icon,
      authMethod: integration.connectionMethod || 'api-key',
      // Top-level URLs for easy access in UI (populated by AI or user)
      docsUrl: storedMetadata.docsUrl,
      dashboardUrl: storedMetadata.dashboardUrl,
      supportUrl: storedMetadata.supportUrl,
      baseUrl: storedMetadata.baseUrl,
      apiVersion: storedMetadata.apiVersion,
      rateLimits: storedMetadata.rateLimits,
      capabilities: storedMetadata.capabilities || [],
      notes: storedMetadata.notes,
      // Full metadata object
      metadata: storedMetadata,
      // Usage stats
      usageStats: {
        propheciesUsing: propheciesCount,
        lastUsed: integration.credentials[0]?.lastVerifiedAt,
      },
      createdAt: integration.createdAt,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching integration:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// PATCH - Update integration metadata
export async function PATCH(req: NextRequest, params: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params.params);
    const integrationId = resolvedParams.id;
    const body = await req.json();

    // Get user's workspaces for access check
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true, role: true },
    });

    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: { in: userWorkspaces.map((w) => w.workspaceId) },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Check if user has permission (owner or admin)
    const membership = userWorkspaces.find((w) => w.workspaceId === integration.workspaceId);
    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
    }

    // Merge new metadata with existing
    const existingMetadata = (integration.oauthMetadata as IntegrationMetadata) || {};
    const updatedMetadata: IntegrationMetadata = {
      ...existingMetadata,
      ...body.metadata,
    };

    // Also allow updating display name and description
    const updateData: any = {
      oauthMetadata: updatedMetadata,
    };
    
    if (body.displayName) {
      updateData.displayName = body.displayName;
    }
    if (body.description !== undefined) {
      updateData.description = body.description;
    }

    await prisma.integrationAccount.update({
      where: { id: integrationId },
      data: updateData,
    });

    return NextResponse.json({ 
      success: true, 
      message: 'Integration updated',
      metadata: updatedMetadata,
    });
  } catch (error) {
    console.error('Error updating integration:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// DELETE - Remove integration
export async function DELETE(req: NextRequest, params: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params.params);
    const integrationId = resolvedParams.id;

    // Get user's workspaces for access check
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true, role: true },
    });

    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: { in: userWorkspaces.map((w) => w.workspaceId) },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Check if user has permission (owner or admin)
    const membership = userWorkspaces.find((w) => w.workspaceId === integration.workspaceId);
    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
    }

    // Delete credentials first
    await prisma.integrationCredential.deleteMany({
      where: { integrationAccountId: integrationId },
    });

    // Delete the integration
    await prisma.integrationAccount.delete({
      where: { id: integrationId },
    });

    return NextResponse.json({ success: true, message: 'Integration removed' });
  } catch (error) {
    console.error('Error deleting integration:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

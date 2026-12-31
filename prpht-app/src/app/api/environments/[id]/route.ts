import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

type RouteParams = { params: Promise<{ id: string }> };

// Helper to get environment with auth check
async function getEnvironmentWithAuth(req: NextRequest, params: RouteParams) {
  const session = await getSession(req);
  if (!session?.user?.id) {
    return { error: 'Unauthorized', status: 401 };
  }

  const resolvedParams = await Promise.resolve(params.params);
  const environmentId = resolvedParams.id;

  const userWorkspaces = await prisma.workspaceMembership.findMany({
    where: { userId: session.user.id },
    select: { workspaceId: true },
  });

  const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

  // Support lookup by either UUID or slug
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(environmentId);
  
  const environment = await prisma.environment.findFirst({
    where: {
      ...(isUUID ? { id: environmentId } : { slug: environmentId }),
      workspaceId: { in: workspaceIds },
    },
    include: {
      workspace: {
        select: { 
          slug: true,
          organization: { select: { slug: true } },
        },
      },
      integrationCredentials: {
        include: {
          integrationAccount: true,
        },
      },
      prophecyVersionDeployments: {
        select: { id: true, deployedAt: true, version: { select: { version: true, prophecy: { select: { name: true } } } } },
        orderBy: { deployedAt: 'desc' },
        take: 10,
      },
    },
  });

  if (!environment) {
    return { error: 'Environment not found', status: 404 };
  }

  return { environment, userId: session.user.id };
}

export async function GET(req: NextRequest, params: RouteParams) {
  try {
    const result = await getEnvironmentWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { environment } = result;
    const lastDeployment = environment.prophecyVersionDeployments[0]?.deployedAt;

    // Group credentials by provider
    const credentialsByProvider: Record<string, { status: string; lastUpdated?: Date }> = {};
    environment.integrationCredentials.forEach((cred) => {
      credentialsByProvider[cred.integrationAccount.provider] = {
        status: cred.status,
        lastUpdated: cred.lastVerifiedAt || cred.createdAt,
      };
    });

    // Parse variables and settings (stored as JSON)
    const variables = (environment as any).variables || {};
    const secrets = (environment as any).secrets || {};
    const settings = (environment as any).settings || {};

    // Transform to match frontend Environment interface
    const transformed = {
      id: environment.slug,
      slug: environment.slug,
      name: environment.name,
      description: environment.description || undefined,
      workspaceSlug: environment.workspace.slug,
      orgSlug: environment.workspace.organization?.slug || 'default',
      sortOrder: environment.sortOrder,
      isActive: true,
      isProduction: environment.isProduction,
      credentialCount: environment.integrationCredentials.length,
      deploymentCount: environment.prophecyVersionDeployments.length,
      lastDeployment: lastDeployment || undefined,
      credentials: credentialsByProvider,
      recentDeployments: environment.prophecyVersionDeployments.map((d) => ({
        id: d.id,
        deployedAt: d.deployedAt,
        version: d.version?.version,
        prophecyName: d.version?.prophecy?.name,
      })),
      // Environment configuration
      variables,
      secrets: Object.keys(secrets).reduce((acc, key) => {
        // Mask secret values, only show that they exist
        acc[key] = '••••••••';
        return acc;
      }, {} as Record<string, string>),
      settings,
    };

    return NextResponse.json(transformed);
  } catch (error: any) {
    console.error('Error fetching environment:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// Update an environment
export async function PUT(req: NextRequest, params: RouteParams) {
  try {
    const result = await getEnvironmentWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { environment } = result;
    const body = await req.json();
    const { name, description, isProduction, sortOrder, variables, secrets, settings } = body;

    // Build update data
    const updateData: Record<string, unknown> = {};
    
    if (name !== undefined) {
      updateData.name = name;
      // Update slug if name changes
      updateData.slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      
      // Check for slug collision
      const existing = await prisma.environment.findFirst({
        where: {
          workspaceId: environment.workspaceId,
          slug: updateData.slug as string,
          id: { not: environment.id },
        },
      });
      if (existing) {
        return NextResponse.json(
          { error: 'An environment with this name already exists' },
          { status: 409 }
        );
      }
    }
    
    if (description !== undefined) updateData.description = description || null;
    if (isProduction !== undefined) updateData.isProduction = isProduction;
    if (sortOrder !== undefined) updateData.sortOrder = sortOrder;
    
    // Update environment variables (merge with existing)
    if (variables !== undefined) {
      const existingVars = (environment as any).variables || {};
      updateData.variables = { ...existingVars, ...variables };
    }
    
    // Update secrets (merge with existing, TODO: encrypt in production)
    if (secrets !== undefined) {
      const existingSecrets = (environment as any).secrets || {};
      // Filter out masked values (••••••••) to prevent overwriting with mask
      const filteredSecrets = Object.entries(secrets).reduce((acc, [key, value]) => {
        if (value !== '••••••••' && value !== '') {
          acc[key] = value;
        }
        return acc;
      }, {} as Record<string, unknown>);
      updateData.secrets = { ...existingSecrets, ...filteredSecrets };
    }
    
    // Update execution settings
    if (settings !== undefined) {
      const existingSettings = (environment as any).settings || {};
      updateData.settings = { ...existingSettings, ...settings };
    }

    const updated = await prisma.environment.update({
      where: { id: environment.id },
      data: updateData,
      include: { workspace: { select: { slug: true } } },
    });

    return NextResponse.json({
      id: updated.slug,
      name: updated.name,
      description: updated.description || undefined,
      workspaceSlug: updated.workspace.slug,
      sortOrder: updated.sortOrder,
      isActive: true,
      isProduction: updated.isProduction,
    });
  } catch (error: any) {
    console.error('Error updating environment:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// Delete an environment
export async function DELETE(req: NextRequest, params: RouteParams) {
  try {
    const result = await getEnvironmentWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { environment } = result;

    // Protect production environments from accidental deletion
    if (environment.isProduction) {
      return NextResponse.json(
        { error: 'Cannot delete production environments. Set isProduction to false first.' },
        { status: 403 }
      );
    }

    // Check for active deployments
    const activeDeployments = await prisma.prophecyVersionDeployment.count({
      where: {
        environmentId: environment.id,
        status: 'active',
      },
    });

    if (activeDeployments > 0) {
      return NextResponse.json(
        { error: `Cannot delete environment with ${activeDeployments} active deployment(s). Please undeploy first.` },
        { status: 409 }
      );
    }

    // Delete credentials first (cascade should handle this, but be explicit)
    await prisma.integrationCredential.deleteMany({
      where: { environmentId: environment.id },
    });

    // Delete the environment
    await prisma.environment.delete({
      where: { id: environment.id },
    });

    return NextResponse.json({ success: true, message: 'Environment deleted' });
  } catch (error: any) {
    console.error('Error deleting environment:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


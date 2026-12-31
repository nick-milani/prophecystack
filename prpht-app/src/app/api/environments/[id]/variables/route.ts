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
  });

  if (!environment) {
    return { error: 'Environment not found', status: 404 };
  }

  return { environment, userId: session.user.id };
}

/**
 * GET /api/environments/[id]/variables
 * Get all variables for an environment
 */
export async function GET(req: NextRequest, params: RouteParams) {
  try {
    const result = await getEnvironmentWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { environment } = result;
    const variables = (environment as any).variables || {};
    const secrets = (environment as any).secrets || {};
    const settings = (environment as any).settings || {};

    return NextResponse.json({
      environmentId: environment.id,
      environmentSlug: environment.slug,
      variables,
      // Mask secret values
      secrets: Object.keys(secrets).reduce((acc, key) => {
        acc[key] = { exists: true, masked: '••••••••' };
        return acc;
      }, {} as Record<string, { exists: boolean; masked: string }>),
      settings,
    });
  } catch (error: any) {
    console.error('Error fetching environment variables:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/environments/[id]/variables
 * Add or update variables/secrets
 * Body: { variables?: Record<string, string>, secrets?: Record<string, string>, settings?: Record<string, any> }
 */
export async function POST(req: NextRequest, params: RouteParams) {
  try {
    const result = await getEnvironmentWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { environment } = result;
    const body = await req.json();
    const { variables, secrets, settings } = body;

    const updateData: Record<string, unknown> = {};
    
    // Merge variables
    if (variables !== undefined) {
      const existingVars = (environment as any).variables || {};
      updateData.variables = { ...existingVars, ...variables };
    }
    
    // Merge secrets (TODO: encrypt values before storing)
    if (secrets !== undefined) {
      const existingSecrets = (environment as any).secrets || {};
      // Filter out masked values to prevent overwriting
      const filteredSecrets = Object.entries(secrets).reduce((acc, [key, value]) => {
        if (value !== '••••••••' && value !== '') {
          acc[key] = value;
        }
        return acc;
      }, {} as Record<string, unknown>);
      updateData.secrets = { ...existingSecrets, ...filteredSecrets };
    }
    
    // Merge settings
    if (settings !== undefined) {
      const existingSettings = (environment as any).settings || {};
      updateData.settings = { ...existingSettings, ...settings };
    }

    const updated = await prisma.environment.update({
      where: { id: environment.id },
      data: updateData,
    });

    return NextResponse.json({
      success: true,
      variables: (updated as any).variables || {},
      secretKeys: Object.keys((updated as any).secrets || {}),
      settings: (updated as any).settings || {},
    });
  } catch (error: any) {
    console.error('Error updating environment variables:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/environments/[id]/variables
 * Delete specific variables/secrets
 * Body: { variableKeys?: string[], secretKeys?: string[] }
 */
export async function DELETE(req: NextRequest, params: RouteParams) {
  try {
    const result = await getEnvironmentWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { environment } = result;
    const body = await req.json();
    const { variableKeys, secretKeys } = body;

    const updateData: Record<string, unknown> = {};
    
    // Remove specified variables
    if (variableKeys && Array.isArray(variableKeys)) {
      const existingVars = { ...((environment as any).variables || {}) };
      variableKeys.forEach(key => {
        delete existingVars[key];
      });
      updateData.variables = existingVars;
    }
    
    // Remove specified secrets
    if (secretKeys && Array.isArray(secretKeys)) {
      const existingSecrets = { ...((environment as any).secrets || {}) };
      secretKeys.forEach(key => {
        delete existingSecrets[key];
      });
      updateData.secrets = existingSecrets;
    }

    const updated = await prisma.environment.update({
      where: { id: environment.id },
      data: updateData,
    });

    return NextResponse.json({
      success: true,
      variables: (updated as any).variables || {},
      secretKeys: Object.keys((updated as any).secrets || {}),
    });
  } catch (error: any) {
    console.error('Error deleting environment variables:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

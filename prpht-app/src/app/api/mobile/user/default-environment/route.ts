import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/user/default-environment
 * Returns user's default environment (or first environment if not set) along with all environments and count
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      include: { workspace: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Get all environments for the workspace
    const environments = await prisma.environment.findMany({
      where: { workspaceId: membership.workspaceId },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        isProduction: true,
      },
    });

    if (environments.length === 0) {
      return NextResponse.json({
        defaultEnvironmentId: null,
        environmentCount: 0,
        environments: [],
      });
    }

    // Default to first environment (lowest sortOrder)
    const defaultEnvironment = environments[0];

    return NextResponse.json({
      defaultEnvironmentId: defaultEnvironment.id,
      environmentCount: environments.length,
      environments: environments.map(env => ({
        id: env.id,
        name: env.name,
        slug: env.slug,
        isProduction: env.isProduction,
      })),
    });
  } catch (error) {
    console.error('Error fetching default environment:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/mobile/user/default-environment
 * Set default environment ID for user (stored client-side, this is just for validation)
 * Note: iOS will store the preference in UserDefaults, this endpoint validates the environment exists
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { environmentId } = body;

    if (!environmentId) {
      return NextResponse.json({ error: 'environmentId is required' }, { status: 400 });
    }

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      select: { workspaceId: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Validate environment belongs to user's workspace
    const environment = await prisma.environment.findFirst({
      where: {
        id: environmentId,
        workspaceId: membership.workspaceId,
      },
    });

    if (!environment) {
      return NextResponse.json({ error: 'Environment not found or access denied' }, { status: 404 });
    }

    // Return success (iOS stores preference locally)
    return NextResponse.json({
      success: true,
      defaultEnvironmentId: environment.id,
    });
  } catch (error) {
    console.error('Error setting default environment:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

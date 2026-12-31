import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check for optional workspaceId filter
    const { searchParams } = new URL(req.url);
    const filterWorkspaceId = searchParams.get('workspaceId');

    // Get user's workspaces
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });

    const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

    if (workspaceIds.length === 0) {
      return NextResponse.json([]);
    }

    // If filtering by specific workspace, verify user has access
    let targetWorkspaceIds = workspaceIds;
    if (filterWorkspaceId) {
      if (!workspaceIds.includes(filterWorkspaceId)) {
        return NextResponse.json({ error: 'Access denied to workspace' }, { status: 403 });
      }
      targetWorkspaceIds = [filterWorkspaceId];
    }

    // Get environments for user's workspaces (or filtered workspace)
    const environments = await prisma.environment.findMany({
      where: { workspaceId: { in: targetWorkspaceIds } },
      orderBy: { sortOrder: 'asc' },
      include: {
        workspace: { 
          select: { 
            slug: true,
            organization: { select: { slug: true } },
          } 
        },
        integrationCredentials: {
          select: { id: true },
        },
        prophecyVersionDeployments: {
          select: { id: true, deployedAt: true },
          orderBy: { deployedAt: 'desc' },
          take: 1,
        },
      },
    });

    // Transform to match frontend Environment interface
    const transformedEnvironments = environments.map((env) => {
      const lastDeployment = env.prophecyVersionDeployments[0]?.deployedAt;
      
      return {
        id: env.id, // Actual database ID for credential matching
        slug: env.slug, // Slug for URL/display purposes
        name: env.name,
        description: env.description || undefined,
        workspaceSlug: env.workspace.slug,
        orgSlug: env.workspace.organization?.slug || 'default',
        sortOrder: env.sortOrder,
        isActive: true,
        isProduction: env.isProduction,
        credentialCount: env.integrationCredentials.length,
        deploymentCount: env.prophecyVersionDeployments.length,
        lastDeployment: lastDeployment || undefined,
      };
    });

    return NextResponse.json(transformedEnvironments);
  } catch (error: any) {
    console.error('Error fetching environments:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// Create a new environment
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { name, description, isProduction } = body;

    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    // Get user's primary workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: session.user.id },
      include: { workspace: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    const workspaceId = membership.workspaceId;
    const workspaceSlug = membership.workspace.slug;

    // Generate slug from name
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    // Check if slug already exists
    const existing = await prisma.environment.findFirst({
      where: { workspaceId, slug },
    });

    if (existing) {
      return NextResponse.json({ error: 'An environment with this name already exists' }, { status: 409 });
    }

    // Get max sortOrder for this workspace
    const maxSortOrder = await prisma.environment.aggregate({
      where: { workspaceId },
      _max: { sortOrder: true },
    });

    const sortOrder = (maxSortOrder._max.sortOrder || 0) + 1;

    // Create the environment
    const environment = await prisma.environment.create({
      data: {
        id: randomUUID(),
        workspaceId,
        name,
        slug,
        description: description || null,
        sortOrder,
        isProduction: isProduction || false,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      id: environment.slug,
      name: environment.name,
      description: environment.description || undefined,
      workspaceSlug,
      sortOrder: environment.sortOrder,
      isActive: true,
      isProduction: environment.isProduction,
      credentialCount: 0,
      deploymentCount: 0,
    });
  } catch (error: any) {
    console.error('Error creating environment:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

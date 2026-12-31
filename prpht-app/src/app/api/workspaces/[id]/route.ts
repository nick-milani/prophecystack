import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

type RouteParams = { params: Promise<{ id: string }> };

// Helper to get workspace with auth/role check
async function getWorkspaceWithAuth(
  req: NextRequest,
  params: RouteParams,
  requiredRoles?: string[],
  allowSystemAdmin: boolean = false
) {
  const session = await getSession(req);
  if (!session?.user?.id) {
    return { error: 'Unauthorized', status: 401 };
  }

  const resolvedParams = await Promise.resolve(params.params);
  const workspaceId = resolvedParams.id;

  // Check if user is system admin (if allowed)
  let userIsSystemAdmin = false;
  if (allowSystemAdmin) {
    userIsSystemAdmin = await isSystemAdmin(session.user.id);
  }

  // Get workspace directly if system admin, otherwise check membership
  let workspace;
  let membership = null;

  if (userIsSystemAdmin) {
    workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        _count: { select: { prophecies: true, memberships: true, environments: true } },
        memberships: {
          include: { user: { select: { id: true, email: true } } },
        },
      },
    });

    if (!workspace) {
      return { error: 'Workspace not found', status: 404 };
    }

    // Find membership if user is a member (optional for system admin)
    membership = await prisma.workspaceMembership.findFirst({
      where: {
        workspaceId,
        userId: session.user.id,
      },
    });
  } else {
    membership = await prisma.workspaceMembership.findFirst({
      where: {
        workspaceId,
        userId: session.user.id,
      },
      include: {
        workspace: {
          include: {
            _count: { select: { prophecies: true, memberships: true, environments: true } },
            memberships: {
              include: { user: { select: { id: true, email: true } } },
            },
          },
        },
      },
    });

    if (!membership) {
      return { error: 'Workspace not found or access denied', status: 404 };
    }

    workspace = membership.workspace;
  }

  if (requiredRoles && !userIsSystemAdmin) {
    if (!membership || !requiredRoles.includes(membership.role)) {
      return { error: `Requires ${requiredRoles.join(' or ')} role`, status: 403 };
    }
  }

  return { 
    membership, 
    workspace, 
    userId: session.user.id, 
    isSystemAdmin: userIsSystemAdmin 
  };
}

// Get single workspace
export async function GET(req: NextRequest, params: RouteParams) {
  try {
    const result = await getWorkspaceWithAuth(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { workspace, membership } = result;

    return NextResponse.json({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      billingPlan: workspace.billingPlan,
      isActive: workspace.isActive,
      createdAt: workspace.createdAt,
      role: membership?.role || null,
      prophecyCount: workspace._count.prophecies,
      memberCount: workspace._count.memberships,
      environmentCount: workspace._count.environments,
      members: workspace.memberships.map((m: { user: { id: string; email: string }; role: string; createdAt: Date }) => ({
        id: m.user.id,
        email: m.user.email,
        role: m.role,
        joinedAt: m.createdAt,
      })),
    });
  } catch (error: any) {
    console.error('Error fetching workspace:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// Update workspace
export async function PUT(req: NextRequest, params: RouteParams) {
  try {
    // Allow system admins to update any workspace
    const result = await getWorkspaceWithAuth(req, params, ['owner', 'admin'], true);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { workspace } = result;
    const body = await req.json();
    const { name, billingPlan, isActive } = body;

    const updateData: Record<string, unknown> = {};

    if (name !== undefined) {
      updateData.name = name;
      // Update slug if name changes
      // Slug must be unique within the same organization
      const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').replace(/-+/g, '-');
      let slug = baseSlug;
      let counter = 1;
      while (true) {
        const existing = await prisma.workspace.findFirst({
          where: { 
            slug, 
            id: { not: workspace.id },
            organizationId: workspace.organizationId || null,
          },
        });
        if (!existing) break;
        slug = `${baseSlug}-${counter}`;
        counter++;
      }
      updateData.slug = slug;
    }

    if (billingPlan !== undefined) updateData.billingPlan = billingPlan;
    if (isActive !== undefined) updateData.isActive = isActive;

    const updated = await prisma.workspace.update({
      where: { id: workspace.id },
      data: updateData,
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      billingPlan: updated.billingPlan,
      isActive: updated.isActive,
    });
  } catch (error: any) {
    console.error('Error updating workspace:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// Delete workspace
export async function DELETE(req: NextRequest, params: RouteParams) {
  try {
    const result = await getWorkspaceWithAuth(req, params, ['owner']);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { workspace } = result;

    // Check if this is the user's only workspace
    const userWorkspaceCount = await prisma.workspaceMembership.count({
      where: { userId: result.userId },
    });

    if (userWorkspaceCount <= 1) {
      return NextResponse.json(
        { error: 'Cannot delete your only workspace. Create another workspace first.' },
        { status: 400 }
      );
    }

    // Delete workspace (cascades to all related data)
    await prisma.workspace.delete({
      where: { id: workspace.id },
    });

    return NextResponse.json({ success: true, message: 'Workspace deleted' });
  } catch (error: any) {
    console.error('Error deleting workspace:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

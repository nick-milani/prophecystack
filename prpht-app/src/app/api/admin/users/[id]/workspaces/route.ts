import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';
import { z } from 'zod';

const createWorkspaceSchema = z.object({
  name: z.string().min(1, 'Workspace name is required'),
  organizationId: z.string().optional(),
});

const deleteWorkspaceSchema = z.object({
  workspaceId: z.string().min(1, 'Workspace ID is required'),
});

/**
 * POST /api/admin/users/[id]/workspaces
 * Create a new workspace for a user (admin only)
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is system admin
    const userIsAdmin = await isSystemAdmin(session.user.id);
    if (!userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: userId } = await params;
    const body = await req.json();
    const { name, organizationId } = createWorkspaceSchema.parse(body);

    // Verify target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // If organizationId provided, verify it exists and user is a member
    let orgId = organizationId || null;
    if (organizationId) {
      const orgMembership = await prisma.orgMembership.findFirst({
        where: {
          userId,
          organizationId,
        },
      });

      if (!orgMembership) {
        // If user isn't a member, add them as owner
        await prisma.orgMembership.create({
          data: {
            id: randomUUID(),
            userId,
            organizationId,
            role: 'owner',
          },
        });
      }
    } else {
      // Get user's first organization if any
      const firstOrg = await prisma.orgMembership.findFirst({
        where: { userId },
        include: { organization: true },
      });
      orgId = firstOrg?.organizationId || null;
    }

    // Generate slug from name
    const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').replace(/-+/g, '-');
    let slug = slugBase;
    let counter = 1;
    while (await prisma.workspace.findFirst({ 
      where: { 
        slug,
        organizationId: orgId || null,
      } 
    })) {
      slug = `${slugBase}${counter}`;
      counter++;
    }

    // Create workspace with the target user as owner
    const workspace = await prisma.workspace.create({
      data: {
        id: randomUUID(),
        name,
        slug,
        organizationId: orgId,
        billingPlan: 'free',
        isActive: true,
        updatedAt: new Date(),
        memberships: {
          create: {
            id: randomUUID(),
            userId,
            role: 'owner',
          },
        },
        // Create default environment (Production only)
        environments: {
          create: [
            { id: randomUUID(), name: 'Production', slug: 'prod', sortOrder: 1, isProduction: true, updatedAt: new Date() },
          ],
        },
      },
      include: {
        _count: { select: { prophecies: true, memberships: true, environments: true } },
        organization: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    return NextResponse.json({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      organization: workspace.organization,
      prophecyCount: workspace._count.prophecies,
      memberCount: workspace._count.memberships,
      environmentCount: workspace._count.environments,
      createdAt: workspace.createdAt,
    });
  } catch (error: any) {
    console.error('Error creating workspace for user:', error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/users/[id]/workspaces
 * Delete a workspace for a user (admin only)
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is system admin
    const userIsAdmin = await isSystemAdmin(session.user.id);
    if (!userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: userId } = await params;
    const body = await req.json();
    const { workspaceId } = deleteWorkspaceSchema.parse(body);

    // Verify target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Verify workspace exists and user is a member
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        userId,
        workspaceId,
      },
      include: {
        workspace: true,
      },
    });

    if (!membership) {
      return NextResponse.json(
        { error: 'Workspace not found or user is not a member' },
        { status: 404 }
      );
    }

    // Check if this is the user's only workspace
    const userWorkspaceCount = await prisma.workspaceMembership.count({
      where: { userId },
    });

    if (userWorkspaceCount <= 1) {
      return NextResponse.json(
        { error: 'Cannot delete user\'s only workspace. Create another workspace first.' },
        { status: 400 }
      );
    }

    // Delete workspace (cascades to all related data)
    await prisma.workspace.delete({
      where: { id: workspaceId },
    });

    return NextResponse.json({ 
      success: true, 
      message: `Workspace "${membership.workspace.name}" deleted` 
    });
  } catch (error: any) {
    console.error('Error deleting workspace for user:', error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

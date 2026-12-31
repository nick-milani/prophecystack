import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

type RouteParams = { params: Promise<{ id: string }> };

/**
 * GET /api/organizations/[id] - Get organization details
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const organization = await prisma.organization.findFirst({
      where: {
        id,
        memberships: {
          some: { userId: session.user.id },
        },
      },
      include: {
        memberships: {
          include: {
            user: {
              select: { id: true, email: true },
            },
          },
        },
        _count: {
          select: { workspaces: true },
        },
      },
    });

    if (!organization) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
    }

    return NextResponse.json({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      billingEmail: organization.billingEmail,
      billingPlan: organization.billingPlan,
      ssoEnabled: organization.ssoEnabled,
      ssoProvider: organization.ssoProvider,
      verifiedDomains: organization.verifiedDomains,
      isActive: organization.isActive,
      createdAt: organization.createdAt,
      memberships: organization.memberships.map((m) => ({
        id: m.id,
        organizationId: m.organizationId,
        userId: m.userId,
        role: m.role,
        createdAt: m.createdAt,
        user: m.user,
      })),
      workspaceCount: organization._count.workspaces,
    });
  } catch (error) {
    console.error('Error fetching organization:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/organizations/[id] - Update organization
 */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    // Check user is admin or owner
    const membership = await prisma.orgMembership.findFirst({
      where: {
        organizationId: id,
        userId: session.user.id,
        role: { in: ['owner', 'admin'] },
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { name, billingEmail, billingPlan } = body;

    const organization = await prisma.organization.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(billingEmail && { billingEmail }),
        ...(billingPlan && { billingPlan }),
      },
    });

    return NextResponse.json({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      billingEmail: organization.billingEmail,
      billingPlan: organization.billingPlan,
      ssoEnabled: organization.ssoEnabled,
      verifiedDomains: organization.verifiedDomains,
      isActive: organization.isActive,
      createdAt: organization.createdAt,
    });
  } catch (error) {
    console.error('Error updating organization:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/organizations/[id] - Delete organization
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    // Only owner can delete
    const membership = await prisma.orgMembership.findFirst({
      where: {
        organizationId: id,
        userId: session.user.id,
        role: 'owner',
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden - only owner can delete' }, { status: 403 });
    }

    // Check for workspaces
    const workspaceCount = await prisma.workspace.count({
      where: { organizationId: id },
    });

    if (workspaceCount > 0) {
      return NextResponse.json(
        { error: 'Cannot delete organization with workspaces. Delete all workspaces first.' },
        { status: 400 }
      );
    }

    await prisma.organization.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting organization:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

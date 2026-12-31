import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin, getUserOrganizationId } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

type RouteParams = { params: Promise<{ id: string }> };

/**
 * POST /api/organizations/[id]/members - Invite member to organization
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: orgId } = await params;

    // Check user is admin or owner
    const membership = await prisma.orgMembership.findFirst({
      where: {
        organizationId: orgId,
        userId: session.user.id,
        role: { in: ['owner', 'admin'] },
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { email, role = 'member' } = body;

    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    // Find user by email
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      // TODO: Send invitation email to non-existing user
      return NextResponse.json(
        { error: 'User not found. Invitation emails coming soon.' },
        { status: 404 }
      );
    }

    // Check if already a member
    const existingMembership = await prisma.orgMembership.findFirst({
      where: { organizationId: orgId, userId: user.id },
    });

    if (existingMembership) {
      return NextResponse.json(
        { error: 'User is already a member of this organization' },
        { status: 400 }
      );
    }

    // Enforce one organization per user (except system admins)
    const userIsSystemAdmin = await isSystemAdmin(user.id);
    if (!userIsSystemAdmin) {
      const existingOrgId = await getUserOrganizationId(user.id);
      if (existingOrgId && existingOrgId !== orgId) {
        return NextResponse.json(
          { error: 'User can only belong to one organization. They must leave their current organization first.' },
          { status: 400 }
        );
      }
    }

    // Add member
    await prisma.orgMembership.create({
      data: {
        id: randomUUID(),
        organizationId: orgId,
        userId: user.id,
        role,
      },
    });

    return NextResponse.json({
      success: true,
      message: `${email} added to organization as ${role}`,
    });
  } catch (error) {
    console.error('Error inviting member:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

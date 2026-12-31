import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { sendWorkspaceInvitationEmail, sendNewUserInvitationEmail } from '@/lib/email';
import { randomUUID, randomBytes } from 'crypto';

type RouteParams = { params: Promise<{ id: string }> };

// Helper to check workspace access and role
async function checkWorkspaceAccess(
  req: NextRequest,
  params: RouteParams,
  requiredRoles?: string[]
) {
  const session = await getSession(req);
  if (!session?.user?.id) {
    return { error: 'Unauthorized', status: 401 };
  }

  const resolvedParams = await Promise.resolve(params.params);
  const workspaceId = resolvedParams.id;

  const membership = await prisma.workspaceMembership.findFirst({
    where: {
      workspaceId,
      userId: session.user.id,
    },
  });

  if (!membership) {
    return { error: 'Workspace not found or access denied', status: 404 };
  }

  if (requiredRoles && !requiredRoles.includes(membership.role)) {
    return { error: `Requires ${requiredRoles.join(' or ')} role`, status: 403 };
  }

  return { workspaceId, userId: session.user.id, role: membership.role };
}

// GET - List all members
export async function GET(req: NextRequest, params: RouteParams) {
  try {
    const result = await checkWorkspaceAccess(req, params);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const members = await prisma.workspaceMembership.findMany({
      where: { workspaceId: result.workspaceId },
      include: {
        user: { select: { id: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json(
      members.map((m) => ({
        id: m.id,
        oderId: m.user.id,
        email: m.user.email,
        role: m.role,
        joinedAt: m.createdAt,
      }))
    );
  } catch (error: any) {
    console.error('Error fetching members:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST - Invite a new member
export async function POST(req: NextRequest, params: RouteParams) {
  try {
    const result = await checkWorkspaceAccess(req, params, ['owner', 'admin']);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const body = await req.json();
    const { email, role = 'member' } = body;

    if (!email || typeof email !== 'string') {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    // Validate role
    const validRoles = ['admin', 'member', 'viewer'];
    if (!validRoles.includes(role)) {
      return NextResponse.json(
        { error: `Invalid role. Must be one of: ${validRoles.join(', ')}` },
        { status: 400 }
      );
    }

    // Only owners can add admins
    if (role === 'admin' && result.role !== 'owner') {
      return NextResponse.json(
        { error: 'Only owners can add admin members' },
        { status: 403 }
      );
    }

    const normalizedEmail = email.toLowerCase();

    // Get workspace and organization info for email
    const workspace = await prisma.workspace.findUnique({
      where: { id: result.workspaceId },
      include: {
        organization: {
          select: { name: true },
        },
      },
    });

    if (!workspace) {
      return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });
    }

    // Get inviter info
    const inviter = await prisma.user.findUnique({
      where: { id: result.userId },
      select: { email: true },
    });

    // Find user by email
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (user) {
      // User exists - add them directly to the workspace
      // Check if already a member
      const existing = await prisma.workspaceMembership.findFirst({
        where: {
          workspaceId: result.workspaceId,
          userId: user.id,
        },
      });

      if (existing) {
        return NextResponse.json(
          { error: 'User is already a member of this workspace' },
          { status: 409 }
        );
      }

      // Add member
      const membership = await prisma.workspaceMembership.create({
        data: {
          id: randomUUID(),
          workspaceId: result.workspaceId,
          userId: user.id,
          role,
        },
        include: {
          user: { select: { id: true, email: true } },
        },
      });

      // Send invitation email (non-blocking)
      sendWorkspaceInvitationEmail(user.email, {
        workspaceName: workspace.name,
        organizationName: workspace.organization?.name || 'Unknown Organization',
        inviterEmail: inviter?.email,
        role,
      })
        .then((success) => {
          if (success) {
            console.log(`Workspace invitation email sent successfully to ${user.email}`);
          } else {
            console.warn(`Failed to send workspace invitation email to ${user.email} - check logs above`);
          }
        })
        .catch((error) => {
          console.error('Failed to send workspace invitation email:', error);
        });

      return NextResponse.json({
        id: membership.id,
        userId: membership.user.id,
        email: membership.user.email,
        role: membership.role,
        joinedAt: membership.createdAt,
        status: 'added',
      });
    } else {
      // User doesn't exist - create a pending invitation
      // Check if an invitation already exists
      const existingInvite = await prisma.workspaceInvitation.findFirst({
        where: {
          email: normalizedEmail,
          workspaceId: result.workspaceId,
          acceptedAt: null,
        },
      });

      if (existingInvite) {
        // Update the existing invitation (refresh token and expiry)
        const token = randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
        
        await prisma.workspaceInvitation.update({
          where: { id: existingInvite.id },
          data: {
            token,
            expiresAt,
            role,
          },
        });

        // Send new invitation email
        sendNewUserInvitationEmail(normalizedEmail, {
          workspaceName: workspace.name,
          organizationName: workspace.organization?.name || 'Unknown Organization',
          inviterEmail: inviter?.email,
          role,
          inviteToken: token,
        })
          .then((success) => {
            if (success) {
              console.log(`New user invitation email re-sent to ${normalizedEmail}`);
            }
          })
          .catch(console.error);

        return NextResponse.json({
          email: normalizedEmail,
          role,
          status: 'pending',
          message: 'Invitation re-sent',
        });
      }

      // Create new invitation
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

      const invitation = await prisma.workspaceInvitation.create({
        data: {
          email: normalizedEmail,
          token,
          workspaceId: result.workspaceId,
          role,
          invitedByUserId: result.userId,
          expiresAt,
        },
      });

      // Send invitation email to create account
      sendNewUserInvitationEmail(normalizedEmail, {
        workspaceName: workspace.name,
        organizationName: workspace.organization?.name || 'Unknown Organization',
        inviterEmail: inviter?.email,
        role,
        inviteToken: token,
      })
        .then((success) => {
          if (success) {
            console.log(`New user invitation email sent to ${normalizedEmail}`);
          } else {
            console.warn(`Failed to send new user invitation email to ${normalizedEmail}`);
          }
        })
        .catch(console.error);

      return NextResponse.json({
        id: invitation.id,
        email: normalizedEmail,
        role,
        status: 'pending',
        expiresAt,
        message: 'Invitation sent - user needs to create an account',
      });
    }
  } catch (error: any) {
    console.error('Error adding member:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// PUT - Update member role
export async function PUT(req: NextRequest, params: RouteParams) {
  try {
    const result = await checkWorkspaceAccess(req, params, ['owner', 'admin']);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const body = await req.json();
    const { memberId, userId, role } = body;

    // Support both memberId and userId
    const targetUserId = userId || memberId;

    if (!targetUserId || !role) {
      return NextResponse.json(
        { error: 'userId and role are required' },
        { status: 400 }
      );
    }

    // Validate role
    const validRoles = ['admin', 'member', 'viewer'];
    if (!validRoles.includes(role)) {
      return NextResponse.json(
        { error: `Invalid role. Must be one of: ${validRoles.join(', ')}` },
        { status: 400 }
      );
    }

    // Only owners can change to/from admin
    if (role === 'admin' && result.role !== 'owner') {
      return NextResponse.json(
        { error: 'Only owners can set admin role' },
        { status: 403 }
      );
    }

    // Find the membership
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        workspaceId: result.workspaceId,
        userId: targetUserId,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    // Can't change owner role
    if (membership.role === 'owner') {
      return NextResponse.json(
        { error: 'Cannot change the role of the workspace owner' },
        { status: 403 }
      );
    }

    // Only owners can demote admins
    if (membership.role === 'admin' && result.role !== 'owner') {
      return NextResponse.json(
        { error: 'Only owners can change admin roles' },
        { status: 403 }
      );
    }

    // Update role
    const updated = await prisma.workspaceMembership.update({
      where: { id: membership.id },
      data: { role },
      include: {
        user: { select: { id: true, email: true } },
      },
    });

    return NextResponse.json({
      id: updated.id,
      userId: updated.user.id,
      email: updated.user.email,
      role: updated.role,
    });
  } catch (error: any) {
    console.error('Error updating member:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// DELETE - Remove a member
export async function DELETE(req: NextRequest, params: RouteParams) {
  try {
    const result = await checkWorkspaceAccess(req, params, ['owner', 'admin']);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    // Find the membership
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        workspaceId: result.workspaceId,
        userId,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    // Can't remove owner
    if (membership.role === 'owner') {
      return NextResponse.json(
        { error: 'Cannot remove the workspace owner' },
        { status: 403 }
      );
    }

    // Only owners can remove admins
    if (membership.role === 'admin' && result.role !== 'owner') {
      return NextResponse.json(
        { error: 'Only owners can remove admin members' },
        { status: 403 }
      );
    }

    // Can't remove yourself (use leave instead)
    if (userId === result.userId) {
      return NextResponse.json(
        { error: 'Cannot remove yourself. Use "Leave Workspace" instead.' },
        { status: 400 }
      );
    }

    // Remove member
    await prisma.workspaceMembership.delete({
      where: { id: membership.id },
    });

    return NextResponse.json({ success: true, message: 'Member removed' });
  } catch (error: any) {
    console.error('Error removing member:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

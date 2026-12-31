import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const checkActivitySchema = z.object({
  email: z.string().email(),
});

/**
 * POST /api/admin/users/check-activity
 * Check user activity and status by email
 */
export async function POST(req: NextRequest) {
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

    const body = await req.json();
    const { email } = checkActivitySchema.parse(body);

    // Check if user exists
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        orgMemberships: {
          include: {
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
        workspaceMemberships: {
          include: {
            workspace: {
              select: {
                id: true,
                name: true,
                slug: true,
                _count: {
                  select: {
                    prophecies: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      // Check waitlist
      const waitlistEntry = await prisma.waitlistEntry.findUnique({
        where: { email },
      });

      return NextResponse.json({
        exists: false,
        onWaitlist: !!waitlistEntry,
        waitlistStatus: waitlistEntry?.status || null,
        waitlistCreatedAt: waitlistEntry?.createdAt || null,
        waitlistApprovedAt: waitlistEntry?.approvedAt || null,
        message: waitlistEntry 
          ? `User is on waitlist with status: ${waitlistEntry.status}`
          : 'User does not exist and is not on waitlist',
      });
    }

    // Get prophecies
    const workspaceIds = user.workspaceMemberships.map(wm => wm.workspaceId);
    let prophecies: any[] = [];
    let runs: any[] = [];
    
    if (workspaceIds.length > 0) {
      prophecies = await prisma.prophecy.findMany({
        where: {
          workspaceId: { in: workspaceIds },
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          workspace: {
            select: {
              name: true,
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
      });

      runs = await prisma.prophecyRun.findMany({
        where: {
          prophecy: {
            workspaceId: { in: workspaceIds },
          },
        },
        select: {
          id: true,
          status: true,
          startedAt: true,
          completedAt: true,
          prophecy: {
            select: {
              name: true,
            },
          },
        },
        orderBy: { startedAt: 'desc' },
        take: 20,
      });
    }

    // Get AI conversations
    const conversations = await prisma.aIConversation.findMany({
      where: {
        userId: user.id,
      },
      select: {
        id: true,
        title: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            messages: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });

    return NextResponse.json({
      exists: true,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt,
        emailVerified: user.emailVerified,
        hasPassword: !!user.passwordHash,
        hasGoogleOAuth: !!user.googleId,
        deletedAt: user.deletedAt,
        isTestAccount: user.isTestAccount,
      },
      organizations: user.orgMemberships.map(om => ({
        id: om.organization.id,
        name: om.organization.name,
        slug: om.organization.slug,
        role: om.role,
      })),
      workspaces: user.workspaceMemberships.map(wm => ({
        id: wm.workspace.id,
        name: wm.workspace.name,
        slug: wm.workspace.slug,
        role: wm.role,
        prophecyCount: wm.workspace._count.prophecies,
      })),
      prophecies: prophecies.map(p => ({
        id: p.id,
        name: p.name,
        status: p.status,
        workspaceName: p.workspace.name,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      runs: runs.map(r => ({
        id: r.id,
        prophecyName: r.prophecy.name,
        status: r.status,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
      })),
      conversations: conversations.map(c => ({
        id: c.id,
        title: c.title,
        status: c.status,
        messageCount: c._count.messages,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
      summary: {
        hasSignedUp: !!(user.passwordHash || user.googleId),
        organizationCount: user.orgMemberships.length,
        workspaceCount: user.workspaceMemberships.length,
        prophecyCount: prophecies.length,
        runCount: runs.length,
        conversationCount: conversations.length,
        lastActivity: prophecies.length > 0 
          ? prophecies[0].updatedAt 
          : conversations.length > 0 
            ? conversations[0].updatedAt 
            : user.createdAt,
      },
    });
  } catch (error: any) {
    console.error('Error checking user activity:', error);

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

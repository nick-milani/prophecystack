import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/admin/users/[id]/details
 * Get detailed information about a user including orgs, workspaces, prophecies
 */
export async function GET(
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

    // Get user with all related data
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        orgMemberships: {
          include: {
            organization: {
              include: {
                _count: {
                  select: {
                    workspaces: true,
                  },
                },
              },
            },
          },
        },
        workspaceMemberships: {
          include: {
            workspace: {
              include: {
                organization: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                  },
                },
                _count: {
                  select: {
                    prophecies: true,
                    memberships: true,
                    environments: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Get user's prophecies across all their workspaces
    const workspaceIds = user.workspaceMemberships.map(wm => wm.workspaceId);
    const prophecies = workspaceIds.length > 0
      ? await prisma.prophecy.findMany({
          where: {
            workspaceId: { in: workspaceIds },
            deletedAt: null,
          },
          select: {
            id: true,
            name: true,
            description: true,
            status: true,
            workspaceId: true,
            createdAt: true,
            updatedAt: true,
            workspace: {
              select: {
                id: true,
                name: true,
              },
            },
            _count: {
              select: {
                runs: true,
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
          take: 100, // Limit to recent 100
        })
      : [];

    // Format response
    const response = {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        createdAt: user.createdAt,
        emailVerified: user.emailVerified,
        isTestAccount: user.isTestAccount,
        isSystemAdmin: user.isSystemAdmin,
      },
      organizations: user.orgMemberships.map(om => ({
        id: om.organization.id,
        name: om.organization.name,
        slug: om.organization.slug,
        role: om.role,
        workspaceCount: om.organization._count.workspaces,
        joinedAt: om.createdAt,
      })),
      workspaces: user.workspaceMemberships.map(wm => ({
        id: wm.workspace.id,
        name: wm.workspace.name,
        slug: wm.workspace.slug,
        role: wm.role,
        organization: wm.workspace.organization ? {
          id: wm.workspace.organization.id,
          name: wm.workspace.organization.name,
          slug: wm.workspace.organization.slug,
        } : null,
        prophecyCount: wm.workspace._count.prophecies,
        memberCount: wm.workspace._count.memberships,
        environmentCount: wm.workspace._count.environments,
        createdAt: wm.workspace.createdAt,
        joinedAt: wm.createdAt,
      })),
      prophecies: prophecies.map(p => ({
        id: p.id,
        name: p.name,
        description: p.description,
        status: p.status,
        workspaceId: p.workspaceId,
        workspaceName: p.workspace.name,
        runCount: p._count.runs,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      stats: {
        organizationCount: user.orgMemberships.length,
        workspaceCount: user.workspaceMemberships.length,
        prophecyCount: prophecies.length,
        totalRunCount: prophecies.reduce((sum, p) => sum + p._count.runs, 0),
      },
    };

    return NextResponse.json(response);
  } catch (error: any) {
    console.error('Error fetching user details:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { verifyAccessToken, extractBearerToken } from '@/lib/auth-mobile';

/**
 * GET /api/mobile/workspaces
 * 
 * Get all workspaces accessible to the user
 */
export async function GET(req: NextRequest) {
  try {
    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAccessToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    // Get user with both org memberships (via organization) and direct workspace memberships
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        // Workspaces via organization membership
        orgMemberships: {
          include: {
            organization: {
              include: {
                workspaces: {
                  select: {
                    id: true,
                    name: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        },
        // Direct workspace memberships (e.g., from Google OAuth signup)
        workspaceMemberships: {
          include: {
            workspace: {
              select: {
                id: true,
                name: true,
                createdAt: true,
                organization: {
                  select: {
                    name: true,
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

    // Collect workspaces from both sources
    const workspaceMap = new Map<string, { id: string; name: string; orgName: string; createdAt: Date }>();

    // Add workspaces from org memberships
    for (const membership of user.orgMemberships) {
      for (const ws of membership.organization.workspaces) {
        if (!workspaceMap.has(ws.id)) {
          workspaceMap.set(ws.id, {
            id: ws.id,
            name: ws.name,
            orgName: membership.organization.name,
            createdAt: ws.createdAt,
          });
        }
      }
    }

    // Add workspaces from direct memberships (may not have org)
    for (const membership of user.workspaceMemberships) {
      if (!workspaceMap.has(membership.workspace.id)) {
        workspaceMap.set(membership.workspace.id, {
          id: membership.workspace.id,
          name: membership.workspace.name,
          orgName: membership.workspace.organization?.name || 'Personal',
          createdAt: membership.workspace.createdAt,
        });
      }
    }

    const allWorkspaceIds = Array.from(workspaceMap.keys());

    // Count non-deleted prophecies per workspace
    const prophecyCounts = await prisma.prophecy.groupBy({
      by: ['workspaceId'],
      where: {
        workspaceId: { in: allWorkspaceIds },
        deletedAt: null, // Only count non-deleted prophecies
      },
      _count: {
        id: true,
      },
    });

    // Create a map for quick lookup
    const countMap = new Map(
      prophecyCounts.map((p) => [p.workspaceId, p._count.id])
    );

    // Build final workspace list
    const workspaces = Array.from(workspaceMap.values()).map((ws) => ({
      id: ws.id,
      name: ws.name,
      organizationName: ws.orgName,
      prophecyCount: countMap.get(ws.id) || 0,
      createdAt: ws.createdAt,
    }));

    return NextResponse.json({ workspaces });
  } catch (error) {
    console.error('Get workspaces error:', error);
    return NextResponse.json(
      { error: 'Failed to get workspaces' },
      { status: 500 }
    );
  }
}


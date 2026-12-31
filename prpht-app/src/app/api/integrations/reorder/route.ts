import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function PUT(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { integrationIds } = await req.json();

    if (!Array.isArray(integrationIds) || integrationIds.length === 0) {
      return NextResponse.json({ error: 'integrationIds array is required' }, { status: 400 });
    }

    // Get user's workspaces for access check
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });
    const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

    // Verify all integrations belong to user's workspaces
    const integrations = await prisma.integrationAccount.findMany({
      where: {
        id: { in: integrationIds },
        workspaceId: { in: workspaceIds },
      },
      select: { id: true },
    });

    if (integrations.length !== integrationIds.length) {
      return NextResponse.json({ error: 'One or more integrations not found or access denied' }, { status: 403 });
    }

    // Update sort order for each integration
    await Promise.all(
      integrationIds.map((id, index) =>
        prisma.integrationAccount.update({
          where: { id },
          data: { sortOrder: index },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error reordering integrations:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const moveProphecySchema = z.object({
  targetWorkspaceId: z.string().min(1, 'Target workspace ID is required'),
});

/**
 * POST /api/prophecies/[id]/move
 * Move a prophecy from one workspace to another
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

    const { id: prophecyId } = await params;
    const body = await req.json();
    const { targetWorkspaceId } = moveProphecySchema.parse(body);

    // Get user's workspace memberships to verify access
    const userMemberships = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true, role: true },
    });

    const userWorkspaceIds = userMemberships.map(m => m.workspaceId);

    // Verify source prophecy exists and user has access
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: { workspace: true },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check user has access to source workspace (owner/admin/member can move)
    const sourceMembership = userMemberships.find(m => m.workspaceId === prophecy.workspaceId);
    if (!sourceMembership) {
      return NextResponse.json(
        { error: 'You do not have access to the source workspace' },
        { status: 403 }
      );
    }

    // Check user has access to target workspace (owner/admin/member can receive)
    const targetMembership = userMemberships.find(m => m.workspaceId === targetWorkspaceId);
    if (!targetMembership) {
      return NextResponse.json(
        { error: 'You do not have access to the target workspace' },
        { status: 403 }
      );
    }

    // Verify target workspace exists
    const targetWorkspace = await prisma.workspace.findUnique({
      where: { id: targetWorkspaceId },
    });

    if (!targetWorkspace) {
      return NextResponse.json({ error: 'Target workspace not found' }, { status: 404 });
    }

    // Don't allow moving to the same workspace
    if (prophecy.workspaceId === targetWorkspaceId) {
      return NextResponse.json(
        { error: 'Prophecy is already in this workspace' },
        { status: 400 }
      );
    }

    // Move the prophecy (this will cascade update related data)
    await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        workspaceId: targetWorkspaceId,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Prophecy moved to ${targetWorkspace.name}`,
    });
  } catch (error) {
    console.error('Error moving prophecy:', error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * Update prophecy status (pause/resume)
 * PATCH /api/prophecies/[id]/status
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

const VALID_STATUSES = ['draft', 'active', 'paused', 'error'] as const;
type ProphecyStatus = typeof VALID_STATUSES[number];

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const body = await request.json();
    const { status } = body as { status: ProphecyStatus };

    if (!status || !VALID_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      );
    }

    // Get the prophecy and check access
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { userId: session.user.id },
            },
          },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Check role for certain status changes
    const membership = prophecy.workspace.memberships[0];
    if (membership.role === 'viewer') {
      return NextResponse.json(
        { error: 'Viewers cannot change prophecy status' },
        { status: 403 }
      );
    }

    // Validate status transitions
    const currentStatus = prophecy.status;
    const validTransitions: Record<string, ProphecyStatus[]> = {
      draft: ['active'],
      active: ['paused', 'draft'],
      paused: ['active', 'draft'],
      error: ['active', 'paused', 'draft'],
    };

    if (!validTransitions[currentStatus]?.includes(status)) {
      return NextResponse.json(
        { error: `Cannot transition from '${currentStatus}' to '${status}'` },
        { status: 400 }
      );
    }

    // Update the prophecy status
    const updated = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: { status },
      select: {
        id: true,
        name: true,
        status: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      prophecy: updated,
    });
  } catch (error) {
    console.error('Error updating prophecy status:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update status' },
      { status: 500 }
    );
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;

    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      select: {
        id: true,
        status: true,
        workspace: {
          include: {
            memberships: {
              where: { userId: session.user.id },
            },
          },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    return NextResponse.json({
      status: prophecy.status,
    });
  } catch (error) {
    console.error('Error getting prophecy status:', error);
    return NextResponse.json(
      { error: 'Failed to get status' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

// POST /api/runs/acknowledge - Acknowledge specific runs or all failed runs
export async function POST(request: NextRequest) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { runIds, acknowledgeAll } = body;

    // Get user's workspace access
    const workspaceMemberships = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });
    const workspaceIds = workspaceMemberships.map(m => m.workspaceId);

    if (workspaceIds.length === 0) {
      return NextResponse.json({ error: 'No workspace access' }, { status: 403 });
    }

    const now = new Date();

    if (acknowledgeAll) {
      // Acknowledge all failed runs in user's workspaces that haven't been acknowledged yet
      const result = await prisma.prophecyRun.updateMany({
        where: {
          workspaceId: { in: workspaceIds },
          status: 'failed',
          acknowledgedAt: null,
        },
        data: {
          acknowledgedAt: now,
        },
      });

      return NextResponse.json({ 
        success: true, 
        acknowledged: result.count,
        message: `Acknowledged ${result.count} alerts`,
      });
    }

    if (runIds && Array.isArray(runIds) && runIds.length > 0) {
      // Acknowledge specific runs (must be in user's workspaces)
      const result = await prisma.prophecyRun.updateMany({
        where: {
          id: { in: runIds },
          workspaceId: { in: workspaceIds },
          acknowledgedAt: null,
        },
        data: {
          acknowledgedAt: now,
        },
      });

      return NextResponse.json({ 
        success: true, 
        acknowledged: result.count,
      });
    }

    return NextResponse.json({ error: 'Must provide runIds or acknowledgeAll' }, { status: 400 });
  } catch (error) {
    console.error('Error acknowledging runs:', error);
    return NextResponse.json({ error: 'Failed to acknowledge runs' }, { status: 500 });
  }
}

// GET /api/runs/acknowledge - Get unacknowledged count
export async function GET(request: NextRequest) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get user's workspace access
    const workspaceMemberships = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });
    const workspaceIds = workspaceMemberships.map(m => m.workspaceId);

    if (workspaceIds.length === 0) {
      return NextResponse.json({ unacknowledgedCount: 0 });
    }

    // Count unacknowledged failed runs
    const count = await prisma.prophecyRun.count({
      where: {
        workspaceId: { in: workspaceIds },
        status: 'failed',
        acknowledgedAt: null,
      },
    });

    return NextResponse.json({ unacknowledgedCount: count });
  } catch (error) {
    console.error('Error getting acknowledge count:', error);
    return NextResponse.json({ error: 'Failed to get count' }, { status: 500 });
  }
}


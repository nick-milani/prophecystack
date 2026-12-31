import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth-mobile';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { randomUUID } from 'crypto';

/**
 * POST /api/mobile/prophecies/[id]/execute
 * Trigger a prophecy run from mobile app
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Get auth token from header
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.slice(7);
    const payload = await verifyAccessToken(token);
    
    if (!payload) {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
    }

    const { id: prophecyId } = await params;

    // Parse request body for test run option
    let isTestRun = false;
    try {
      const body = await req.json();
      isTestRun = body.isTestRun === true;
    } catch {
      // No body or invalid JSON - defaults to false (normal run)
    }

    // Get all workspaces user has access to (via workspace membership and org membership)
    const [workspaceMemberships, orgMemberships] = await Promise.all([
      prisma.workspaceMembership.findMany({
        where: { userId: payload.sub },
        select: { workspaceId: true },
      }),
      prisma.orgMembership.findMany({
        where: { userId: payload.sub },
        select: { 
          organization: {
            select: {
              workspaces: {
                select: { id: true }
              }
            }
          }
        },
      }),
    ]);

    // Combine all workspace IDs user has access to
    const workspaceIds = new Set<string>();
    workspaceMemberships.forEach(m => workspaceIds.add(m.workspaceId));
    orgMemberships.forEach(m => {
      m.organization.workspaces.forEach(w => workspaceIds.add(w.id));
    });

    if (workspaceIds.size === 0) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Verify prophecy belongs to a workspace the user has access to
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspaceId: { in: Array.from(workspaceIds) },
        deletedAt: null,
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId,
        workspaceId: prophecy.workspaceId,
        createdByUserId: payload.sub,
        triggerType: isTestRun ? 'test' : 'manual',
        isTestRun,
        status: 'pending',
      },
    });

    await emitProphecyRunRequested({
      runId,
      prophecyId,
      workspaceId: prophecy.workspaceId,
      userId: payload.sub,
      triggerType: isTestRun ? 'test' : 'manual',
      isTestRun,
    });

    return NextResponse.json({
      success: true,
      runId,
      status: 'pending',
      message: 'Run queued. Poll GET /api/runs/[runId] for status.',
    });

  } catch (error: any) {
    console.error('Mobile prophecy execution error:', error);
    return NextResponse.json(
      { error: error.message || 'Execution failed' },
      { status: 500 }
    );
  }
}


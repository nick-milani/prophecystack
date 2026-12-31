import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { randomUUID } from 'crypto';

/**
 * POST /api/mobile/prophecies/[id]/test-and-deploy
 * 
 * Tests the prophecy, and if successful:
 * 1. Increments the version
 * 2. Deploys to the same environment as before
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;

    // Get the prophecy with its deployments
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { userId: auth.userId },
            },
          },
        },
        steps: {
          where: { isEnabled: true },
          orderBy: { stepOrder: 'asc' },
        },
        deployments: {
          where: { status: 'active' },
          include: {
            environment: true,
            version: true,
          },
          orderBy: { deployedAt: 'desc' },
          take: 1, // Get the most recent active deployment
        },
        versions: {
          orderBy: { createdAt: 'desc' },
          take: 1, // Get current version
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check user has access
    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Step 1: Queue test run (async). Client should poll GET /api/runs/[runId], then call deploy if passed.
    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId,
        workspaceId: prophecy.workspaceId,
        createdByUserId: auth.userId,
        triggerType: 'manual',
        isTestRun: true,
        status: 'pending',
      },
    });
    await emitProphecyRunRequested({
      runId,
      prophecyId,
      workspaceId: prophecy.workspaceId,
      userId: auth.userId,
      triggerType: 'manual',
      isTestRun: true,
    });

    return NextResponse.json({
      success: true,
      runId,
      status: 'pending',
      message: 'Test queued. Poll GET /api/runs/[runId] for result. If status success, call deploy separately.',
    });
  } catch (error: any) {
    console.error('Error in test-and-deploy:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

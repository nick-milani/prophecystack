/**
 * Retry a failed prophecy run
 * POST /api/runs/[id]/retry
 * Creates a new pending run, emits prophecy/run.requested, returns runId for polling.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { randomUUID } from 'crypto';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: runId } = await params;

    const originalRun = await prisma.prophecyRun.findUnique({
      where: { id: runId },
      include: {
        prophecy: {
          include: {
            workspace: {
              include: {
                memberships: { where: { userId: session.user.id } },
              },
            },
          },
        },
      },
    });

    if (!originalRun) {
      return NextResponse.json({ error: 'Run not found' }, { status: 404 });
    }
    if (originalRun.prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    if (originalRun.status !== 'failed') {
      return NextResponse.json(
        { error: 'Only failed runs can be retried' },
        { status: 400 }
      );
    }

    const newRunId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: newRunId,
        prophecyId: originalRun.prophecyId,
        workspaceId: originalRun.workspaceId,
        environmentId: originalRun.environmentId,
        createdByUserId: session.user.id,
        triggerType: 'manual',
        isTestRun: false,
        status: 'pending',
        triggerMetadata: {
          retryOf: runId,
          originalTriggerType: originalRun.triggerType,
          retriedAt: new Date().toISOString(),
        },
      },
    });

    await emitProphecyRunRequested({
      runId: newRunId,
      prophecyId: originalRun.prophecyId,
      workspaceId: originalRun.workspaceId,
      environmentId: originalRun.environmentId ?? undefined,
      userId: session.user.id,
      triggerType: 'manual',
      isTestRun: false,
      triggerMetadata: {
        retryOf: runId,
        originalTriggerType: originalRun.triggerType,
        retriedAt: new Date().toISOString(),
      },
    });

    return NextResponse.json({
      success: true,
      runId: newRunId,
      status: 'pending',
      message: 'Retry queued. Poll GET /api/runs/[runId] for status.',
    });
  } catch (error) {
    console.error('Error retrying run:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to retry run' },
      { status: 500 }
    );
  }
}

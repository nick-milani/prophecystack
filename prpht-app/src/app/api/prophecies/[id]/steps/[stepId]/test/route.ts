import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { randomUUID } from 'crypto';

/**
 * POST /api/prophecies/[id]/steps/[stepId]/test
 * Queue step test (async). Returns runId for polling; worker runs via Inngest.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; stepId: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId, stepId } = await params;

    let testInput: Record<string, unknown> | undefined;
    let environmentId: string | undefined;
    try {
      const body = await req.json();
      testInput = body.testInput;
      environmentId = body.environmentId;
    } catch {
      /* no body */
    }

    const memberships = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });
    if (memberships.length === 0) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }
    const workspaceIds = memberships.map((m) => m.workspaceId);

    const step = await prisma.prophecyStep.findFirst({
      where: {
        id: stepId,
        prophecyId,
        prophecy: { workspaceId: { in: workspaceIds } },
      },
      include: { prophecy: { select: { workspaceId: true } } },
    });
    if (!step) {
      return NextResponse.json({ error: 'Step not found' }, { status: 404 });
    }

    const inputToUse = testInput ?? (step.testInput as Record<string, unknown> | null) ?? undefined;

    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId,
        workspaceId: step.prophecy.workspaceId,
        environmentId: environmentId ?? null,
        createdByUserId: session.user.id,
        triggerType: 'test',
        isTestRun: true,
        status: 'pending',
      },
    });

    await emitProphecyRunRequested({
      runId,
      prophecyId,
      workspaceId: step.prophecy.workspaceId,
      environmentId,
      userId: session.user.id,
      triggerType: 'test',
      isTestRun: true,
      stepIds: [stepId],
      testInput: inputToUse,
    });

    return NextResponse.json({
      runId,
      stepId,
      status: 'pending',
      message: 'Step test queued. Poll GET /api/runs/[runId] for status and step output.',
    });
  } catch (error: unknown) {
    console.error('Step test error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Test failed' },
      { status: 500 }
    );
  }
}

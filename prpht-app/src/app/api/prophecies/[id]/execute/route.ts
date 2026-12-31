import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { randomUUID } from 'crypto';

/**
 * POST /api/prophecies/[id]/execute
 * Queue prophecy execution (async). Returns runId immediately; worker runs via Inngest.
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
    const body = await req.json().catch(() => ({}));
    const { environmentId, isTestRun = false } = body;

    const memberships = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });
    if (memberships.length === 0) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }
    const workspaceIds = memberships.map((m) => m.workspaceId);

    const prophecy = await prisma.prophecy.findFirst({
      where: { id: prophecyId, workspaceId: { in: workspaceIds } },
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
        environmentId: environmentId ?? null,
        createdByUserId: session.user.id,
        triggerType: isTestRun ? 'test' : 'manual',
        isTestRun,
        status: 'pending',
      },
    });

    await emitProphecyRunRequested({
      runId,
      prophecyId,
      workspaceId: prophecy.workspaceId,
      environmentId,
      userId: session.user.id,
      triggerType: isTestRun ? 'test' : 'manual',
      isTestRun,
    });

    return NextResponse.json({
      runId,
      status: 'pending',
      message: 'Run queued. Poll GET /api/runs/[runId] for status.',
    });
  } catch (error: unknown) {
    console.error('Prophecy execute error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Execution failed' },
      { status: 500 }
    );
  }
}

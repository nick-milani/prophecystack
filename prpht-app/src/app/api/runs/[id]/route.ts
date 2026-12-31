import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const runId = resolvedParams.id;

    // Get user's workspaces
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });

    const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

    // Fetch run with steps
    const run = await prisma.prophecyRun.findFirst({
      where: {
        id: runId,
        workspaceId: { in: workspaceIds },
      },
      include: {
        prophecy: {
          select: {
            id: true,
            name: true,
          },
        },
        environment: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
      },
    });

    if (!run) {
      return NextResponse.json({ error: 'Run not found' }, { status: 404 });
    }

    // Calculate step stats
    const stepsTotal = run.steps.length;
    const stepsCompleted = run.steps.filter((s: any) => s.status === 'success').length;

    // Transform to match frontend interface
    const transformedRun = {
      id: run.id,
      prophecyId: run.prophecyId,
      prophecyName: run.prophecy.name,
      environmentId: run.environment?.slug || run.environmentId,
      environmentName: run.environment?.name || 'Unknown',
      status: run.status,
      trigger: run.triggerType || 'manual',
      isTestRun: run.isTestRun,
      startedAt: run.startedAt.toISOString(),
      completedAt: run.completedAt?.toISOString() || null,
      duration: run.completedAt
        ? Math.round((run.completedAt.getTime() - run.startedAt.getTime()) / 1000)
        : null,
      durationMs: run.completedAt
        ? run.completedAt.getTime() - run.startedAt.getTime()
        : null,
      error: run.errorMessage || null,
      stepsCompleted,
      stepsTotal,
      steps: run.steps.map((step: any) => ({
        id: step.id,
        stepId: step.prophecyStepId,
        name: step.stepName,
        order: step.stepOrder,
        status: step.status,
        startedAt: step.startedAt.toISOString(),
        completedAt: step.completedAt?.toISOString() || null,
        durationMs: step.durationMs ? Number(step.durationMs) : null,
        inputData: step.inputData,
        outputData: step.outputData,
        error: step.errorMessage,
        logs: step.logs || [],
      })),
    };

    return NextResponse.json(transformedRun);
  } catch (error: any) {
    console.error('Error fetching run:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const searchParams = req.nextUrl.searchParams;
    const limit = parseInt(searchParams.get('limit') || '50');
    const prophecyId = searchParams.get('prophecyId');

    // Get user's workspaces
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });

    const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

    const where: any = {
      workspaceId: { in: workspaceIds },
    };

    if (prophecyId) {
      where.prophecyId = prophecyId;
    }

    const runs = await prisma.prophecyRun.findMany({
      where,
      include: {
        prophecy: {
          select: { name: true },
        },
        environment: {
          select: { name: true, slug: true },
        },
      steps: {
        orderBy: { stepOrder: 'asc' },
      },
      },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });

    const formatted = runs.map((run) => ({
      id: run.id,
      prophecyId: run.prophecyId,
      prophecyName: run.prophecy.name,
      environmentId: run.environmentId,
      environmentName: run.environment?.name || 'Test',
      environment: run.environment?.slug || 'test',
      workspaceId: run.workspaceId,
      status: run.status,
      triggerType: run.triggerType,
      isTestRun: run.isTestRun,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      duration: run.completedAt
        ? run.completedAt.getTime() - run.startedAt.getTime()
        : null,
      errorMessage: run.errorMessage,
      steps: run.steps.map((step) => ({
        id: step.id,
        name: step.stepName,
        status: step.status,
        duration: step.durationMs ? Number(step.durationMs) : null,
        error: step.errorMessage,
      })),
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error('Error fetching runs:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}


import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:read') || await checkPermission(auth, 'api:runs') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    // Get accessible workspaces
    const workspaceIds = await getAccessibleWorkspaces(auth);

    if (workspaceIds.length === 0) {
      return NextResponse.json([]);
    }

    // Get prophecyId filter if provided
    const searchParams = req.nextUrl.searchParams;
    const prophecyId = searchParams.get('prophecyId');

    // Build query
    const where: any = {
      workspaceId: { in: workspaceIds },
    };

    if (prophecyId) {
      where.prophecyId = prophecyId;
    }

    // Fetch runs
    const runs = await prisma.prophecyRun.findMany({
      where,
      orderBy: { startedAt: 'desc' },
      take: 100, // Limit to recent 100 runs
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
      },
    });

    // Transform to match frontend ProphecyRun interface
    const transformedRuns = runs.map((run) => ({
      id: run.id,
      prophecyId: run.prophecyId,
      prophecyName: run.prophecy.name,
      environmentId: run.environment?.slug || run.environmentId,
      environmentName: run.environment?.name || 'Unknown',
      status: run.status,
      trigger: run.triggerType || 'manual',
      startedAt: run.startedAt.toISOString(),
      completedAt: run.completedAt?.toISOString() || null,
      duration: run.completedAt
        ? Math.round((run.completedAt.getTime() - run.startedAt.getTime()) / 1000)
        : null,
      error: run.errorMessage || null,
      stepsCompleted: 0, // TODO: Calculate from step results
      stepsTotal: 0, // TODO: Get from prophecy steps
    }));

    return NextResponse.json(transformedRuns);
  } catch (error: any) {
    console.error('Error fetching runs:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


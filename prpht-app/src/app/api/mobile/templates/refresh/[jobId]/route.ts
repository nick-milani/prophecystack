import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/templates/refresh/:jobId
 * Check status of a template refresh job
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> | { jobId: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const jobId = resolvedParams.jobId;

    const job = await prisma.backgroundJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    // Verify this job belongs to the user
    if (job.triggeredBy !== auth.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const output = job.output as Record<string, unknown> | null;

    return NextResponse.json({
      jobId: job.id,
      status: job.status,
      progress: job.progress,
      createdAt: job.createdAt.toISOString(),
      startedAt: job.startedAt?.toISOString(),
      completedAt: job.completedAt?.toISOString(),
      result: job.status === 'completed' ? {
        generated: output?.generated || [],
        count: output?.count || 0,
        message: output?.message || 'Templates generated',
      } : null,
      error: job.status === 'failed' ? job.error : null,
    });
  } catch (error) {
    console.error('Error checking job status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

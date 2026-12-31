import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { startBackgroundJob, getJobStatus, getRecentJobs, type JobType } from '@/lib/jobs/runner';

/**
 * POST /api/admin/jobs
 * Start a background job (returns immediately with job ID)
 * 
 * Body: { job: 'rotate_templates' | 'seed_templates' | 'evaluate_reports' }
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is sys admin
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });

    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await req.json();
    const { job } = body;

    // Validate job type
    const validJobs: JobType[] = ['rotate_templates', 'seed_templates', 'evaluate_reports'];
    if (!validJobs.includes(job)) {
      return NextResponse.json({ error: `Unknown job: ${job}` }, { status: 400 });
    }

    console.log(`[Admin] Job '${job}' triggered by ${session.user.id}`);

    // Start the job async - returns immediately
    const { jobId, alreadyRunning } = await startBackgroundJob(job, session.user.id);

    if (alreadyRunning) {
      return NextResponse.json({
        status: 'already_running',
        message: `A ${job} job is already running`,
        jobId,
      });
    }

    return NextResponse.json({
      status: 'started',
      message: `Job '${job}' started in background`,
      jobId,
    });
  } catch (error) {
    console.error('Error starting admin job:', error);
    return NextResponse.json({ 
      error: 'Internal server error', 
      details: error instanceof Error ? error.message : 'Unknown error' 
    }, { status: 500 });
  }
}

/**
 * GET /api/admin/jobs
 * Get list of available jobs, their status, and recent history
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is sys admin
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });

    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Check for jobId query param to get specific job status
    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');
    
    if (jobId) {
      const jobStatus = await getJobStatus(jobId);
      if (!jobStatus) {
        return NextResponse.json({ error: 'Job not found' }, { status: 404 });
      }
      return NextResponse.json({ job: jobStatus });
    }

    // Get stats and recent jobs
    const [activeTemplates, pendingReports, recentJobs, runningJobs] = await Promise.all([
      prisma.dynamicTemplate.count({ where: { isActive: true } }),
      prisma.userReport.count({ where: { status: 'pending' } }),
      getRecentJobs(undefined, 20),
      prisma.backgroundJob.findMany({
        where: { status: { in: ['pending', 'running'] } },
        select: { id: true, type: true, status: true, progress: true, progressText: true },
      }),
    ]);

    return NextResponse.json({
      jobs: [
        {
          id: 'rotate_templates',
          name: 'Rotate Templates',
          description: 'Rotate out old templates and generate new AI templates',
          stats: { activeTemplates },
          isRunning: runningJobs.some(j => j.type === 'rotate_templates'),
        },
        {
          id: 'seed_templates',
          name: 'Seed Templates',
          description: 'Initialize templates if database is empty',
          stats: { activeTemplates },
          isRunning: runningJobs.some(j => j.type === 'seed_templates'),
        },
        {
          id: 'evaluate_reports',
          name: 'Evaluate Reports',
          description: 'Run AI evaluation on pending user reports',
          stats: { pendingReports },
          isRunning: runningJobs.some(j => j.type === 'evaluate_reports'),
        },
      ],
      runningJobs,
      recentJobs,
    });
  } catch (error) {
    console.error('Error getting admin jobs:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

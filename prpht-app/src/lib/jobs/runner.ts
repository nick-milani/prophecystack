/**
 * Background Job Runner
 * 
 * Handles async execution of long-running tasks without blocking API responses.
 * Jobs are tracked in the BackgroundJob table for status monitoring.
 */

import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import { rotateTemplates, initializeDynamicTemplates } from '@/lib/templates/rotation';

export type JobType = 'rotate_templates' | 'seed_templates' | 'evaluate_reports' | 'generate_prophecy';

export interface JobResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

/**
 * Start a background job
 * Returns immediately with job ID - processing happens async
 */
export async function startBackgroundJob(
  type: JobType,
  triggeredBy: string,
  input?: Record<string, unknown>
): Promise<{ jobId: string; alreadyRunning?: boolean }> {
  // Check if there's already a running job of this type
  const runningJob = await prisma.backgroundJob.findFirst({
    where: {
      type,
      status: { in: ['pending', 'running'] },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (runningJob) {
    return { jobId: runningJob.id, alreadyRunning: true };
  }

  // Create the job record
  const job = await prisma.backgroundJob.create({
    data: {
      type,
      status: 'pending',
      triggeredBy,
      input: (input ?? Prisma.JsonNull) as Prisma.InputJsonValue,
    },
  });

  // Start processing in background (fire and forget)
  // Using setImmediate to not block the current execution
  setImmediate(() => {
    processJob(job.id).catch((err) => {
      console.error(`[JobRunner] Failed to process job ${job.id}:`, err);
    });
  });

  return { jobId: job.id };
}

/**
 * Process a job (called async)
 */
async function processJob(jobId: string): Promise<void> {
  console.log(`[JobRunner] Starting job ${jobId}`);
  
  // Mark as running
  const job = await prisma.backgroundJob.update({
    where: { id: jobId },
    data: {
      status: 'running',
      startedAt: new Date(),
    },
  });

  try {
    let result: JobResult;

    switch (job.type) {
      case 'rotate_templates':
        result = await runRotateTemplates(jobId);
        break;
      case 'seed_templates':
        result = await runSeedTemplates(jobId);
        break;
      case 'evaluate_reports':
        result = await runEvaluateReports(jobId);
        break;
      default:
        result = { success: false, error: `Unknown job type: ${job.type}` };
    }

    // Mark as completed
    await prisma.backgroundJob.update({
      where: { id: jobId },
      data: {
        status: result.success ? 'completed' : 'failed',
        output: (result.data ?? null) as Prisma.InputJsonValue,
        error: result.error || null,
        progress: 100,
        completedAt: new Date(),
      },
    });

    console.log(`[JobRunner] Job ${jobId} completed:`, result.success ? 'success' : 'failed');
  } catch (error) {
    console.error(`[JobRunner] Job ${jobId} failed with exception:`, error);
    
    await prisma.backgroundJob.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        completedAt: new Date(),
      },
    });
  }
}

/**
 * Update job progress
 */
async function updateProgress(jobId: string, progress: number, text?: string): Promise<void> {
  await prisma.backgroundJob.update({
    where: { id: jobId },
    data: {
      progress: Math.min(100, Math.max(0, progress)),
      progressText: text || null,
    },
  });
}

/**
 * Get job status
 */
export async function getJobStatus(jobId: string): Promise<{
  id: string;
  type: string;
  status: string;
  progress: number;
  progressText: string | null;
  output: unknown;
  error: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
} | null> {
  return prisma.backgroundJob.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      type: true,
      status: true,
      progress: true,
      progressText: true,
      output: true,
      error: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
    },
  });
}

/**
 * Get recent jobs for a type
 */
export async function getRecentJobs(type?: JobType, limit: number = 10) {
  return prisma.backgroundJob.findMany({
    where: type ? { type } : undefined,
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      type: true,
      status: true,
      progress: true,
      progressText: true,
      triggeredBy: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
    },
  });
}

// === Job Implementations ===

async function runRotateTemplates(jobId: string): Promise<JobResult> {
  try {
    await updateProgress(jobId, 10, 'Starting template rotation...');
    
    const result = await rotateTemplates(`job:${jobId}`);
    
    await updateProgress(jobId, 100, 'Rotation complete');
    
    return {
      success: result.success,
      data: result,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

async function runSeedTemplates(jobId: string): Promise<JobResult> {
  try {
    await updateProgress(jobId, 10, 'Checking existing templates...');
    
    const currentCount = await prisma.dynamicTemplate.count({ where: { isActive: true } });
    
    if (currentCount > 0) {
      return {
        success: true,
        data: {
          message: `Already have ${currentCount} active templates`,
          skipped: true,
        },
      };
    }

    await updateProgress(jobId, 20, 'Generating initial templates...');
    
    const count = await initializeDynamicTemplates();
    
    await updateProgress(jobId, 100, 'Seeding complete');
    
    return {
      success: true,
      data: {
        templatesCreated: count,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

async function runEvaluateReports(jobId: string): Promise<JobResult> {
  try {
    await updateProgress(jobId, 10, 'Fetching pending reports...');
    
    // Call the internal evaluate function
    // For now, we'll make a fetch call to the cron endpoint
    const baseUrl = process.env.NEXTAUTH_URL || process.env.VERCEL_URL || 'http://localhost:3000';
    const cronUrl = new URL('/api/cron/evaluate-reports', baseUrl);
    
    await updateProgress(jobId, 30, 'Evaluating reports with AI...');
    
    const response = await fetch(cronUrl.toString(), {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.CRON_SECRET || ''}`,
      },
    });
    
    const result = await response.json();
    
    await updateProgress(jobId, 100, 'Evaluation complete');
    
    return {
      success: response.ok,
      data: result,
      error: response.ok ? undefined : result.error,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

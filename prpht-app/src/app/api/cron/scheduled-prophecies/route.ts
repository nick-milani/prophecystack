import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { CronExpressionParser } from 'cron-parser';

/**
 * Check if a cron expression should run now (within the last 5 minutes)
 */
function shouldRunCronNow(cronExpression: string, timezone: string = 'UTC'): boolean {
  try {
    const interval = CronExpressionParser.parse(cronExpression, {
      currentDate: new Date(),
      tz: timezone,
    });
    
    const prev = interval.prev().toDate();
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    
    // Should run if the previous scheduled time was within the last 5 minutes
    return prev >= fiveMinutesAgo && prev <= now;
  } catch (error) {
    console.error(`[Scheduler] Invalid cron expression: ${cronExpression}`, error);
    return false;
  }
}

/**
 * Check if an interval-based trigger should run
 */
function shouldRunIntervalNow(
  intervalMinutes: number,
  lastTriggeredAt: Date | null
): boolean {
  if (!lastTriggeredAt) {
    // Never run before, should run now
    return true;
  }
  
  const now = new Date();
  const timeSinceLastRun = now.getTime() - lastTriggeredAt.getTime();
  const intervalMs = intervalMinutes * 60 * 1000;
  
  return timeSinceLastRun >= intervalMs;
}

/**
 * GET /api/cron/scheduled-prophecies
 * 
 * Endpoint for cron-job.org to trigger scheduled prophecy execution
 * Runs every 5 minutes to check and execute scheduled prophecies
 * 
 * Optional: Protect with Authorization header
 * Set CRON_SECRET in environment variables and configure cron-job.org to send:
 * Authorization: Bearer YOUR_CRON_SECRET
 */
export async function GET(req: NextRequest) {
  try {
    // Refuse unless the cron secret is set and matches
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      console.warn('[Cron] Unauthorized cron request');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    console.log('[Cron] Scheduled prophecy runner started');

    // Step 1: Get all enabled schedule triggers
    const triggers = await prisma.prophecyTrigger.findMany({
      where: {
        triggerType: 'schedule',
        isEnabled: true,
        prophecy: {
          status: 'active',
        },
      },
      include: {
        prophecy: {
          select: { id: true, name: true, workspaceId: true, status: true },
        },
        environment: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (triggers.length === 0) {
      console.log('[Cron] No scheduled triggers to process');
      return NextResponse.json({ processed: 0 });
    }

    console.log(`[Cron] Found ${triggers.length} schedule triggers to check`);

    // Step 2: Filter triggers that should run now
    const triggersToRun = triggers.filter((trigger) => {
      // Check cron expression
      if (trigger.cronExpression) {
        return shouldRunCronNow(trigger.cronExpression, trigger.timezone || 'UTC');
      }
      
      // Check interval
      if (trigger.intervalMinutes) {
        const lastTriggered = trigger.lastTriggeredAt 
          ? new Date(trigger.lastTriggeredAt) 
          : null;
        return shouldRunIntervalNow(trigger.intervalMinutes, lastTriggered);
      }
      
      return false;
    });

    if (triggersToRun.length === 0) {
      console.log('[Cron] No triggers due to run right now');
      return NextResponse.json({ processed: 0, checked: triggers.length });
    }

    console.log(`[Cron] ${triggersToRun.length} triggers due to run`);

    // Step 3: Execute each trigger
    const results: Array<{
      triggerId: string;
      prophecyName: string;
      environment: string;
      success: boolean;
      runId?: string;
      error?: string;
    }> = [];

    for (const trigger of triggersToRun) {
      try {
        console.log(
          `[Cron] Queuing scheduled prophecy: ${trigger.prophecy.name} in ${trigger.environment.name}`
        );
        const scheduledAt = new Date().toISOString();
        await emitProphecyRunRequested({
          prophecyId: trigger.prophecyId,
          workspaceId: trigger.prophecy.workspaceId,
          environmentId: trigger.environmentId,
          triggerType: 'schedule',
          isTestRun: false,
          triggerMetadata: {
            triggerId: trigger.id,
            scheduledAt,
            cronExpression: trigger.cronExpression,
            intervalMinutes: trigger.intervalMinutes,
          },
        });
        await prisma.prophecyTrigger.update({
          where: { id: trigger.id },
          data: {
            lastTriggeredAt: new Date(),
            triggerCount: { increment: 1 },
          },
        });

        results.push({
          triggerId: trigger.id,
          prophecyName: trigger.prophecy.name,
          environment: trigger.environment.name,
          success: true,
        });
        console.log(`[Cron] Queued: ${trigger.prophecy.name}`);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`[Cron] Failed to execute trigger ${trigger.id}: ${errorMessage}`);
        
        results.push({
          triggerId: trigger.id,
          prophecyName: trigger.prophecy.name,
          environment: trigger.environment.name,
          success: false,
          error: errorMessage,
        });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    console.log(`[Cron] Completed: ${successCount}/${results.length} prophecies executed successfully`);

    return NextResponse.json({
      processed: results.length,
      successful: successCount,
      failed: results.length - successCount,
      results,
    });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Cron] Error in scheduled prophecy runner:', errorMessage);
    return NextResponse.json(
      { error: 'Internal server error', message: errorMessage },
      { status: 500 }
    );
  }
}

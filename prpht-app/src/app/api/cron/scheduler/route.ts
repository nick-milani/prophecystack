import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';

// Vercel cron secret for security
const CRON_SECRET = process.env.CRON_SECRET;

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
  
  // Add 30-second tolerance to avoid edge cases where cron fires slightly early
  const toleranceMs = 30 * 1000;
  
  return timeSinceLastRun >= (intervalMs - toleranceMs);
}

/**
 * Check if a cron expression should run now (within the last 5 minutes)
 */
function shouldRunCronNow(cronExpression: string): boolean {
  try {
    // Dynamically import cron-parser to handle edge runtime
    const { CronExpressionParser } = require('cron-parser');
    const interval = CronExpressionParser.parse(cronExpression, {
      currentDate: new Date(),
      tz: 'UTC',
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
 * Vercel Cron Job endpoint - runs every 5 minutes
 * Checks all enabled schedule triggers and executes those that are due
 */
export async function GET(request: NextRequest) {
  console.log('[Cron Scheduler] Starting scheduled trigger check');
  
  // Verify cron secret in production
  if (process.env.NODE_ENV === 'production' && CRON_SECRET) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      console.error('[Cron Scheduler] Unauthorized request');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  try {
    // Get all enabled schedule triggers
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

    console.log(`[Cron Scheduler] Found ${triggers.length} schedule triggers to check`);

    if (triggers.length === 0) {
      return NextResponse.json({ 
        success: true, 
        processed: 0,
        message: 'No scheduled triggers to process'
      });
    }

    // Filter triggers that should run now
    const triggersToRun = triggers.filter((trigger) => {
      const now = new Date();
      
      // Check cron expression
      if (trigger.cronExpression) {
        // Skip 'manual' schedules - they only run on demand
        if (trigger.cronExpression === 'manual') {
          return false;
        }
        
        const shouldRun = shouldRunCronNow(trigger.cronExpression);
        console.log(`[Cron Scheduler] Trigger ${trigger.id} (cron: ${trigger.cronExpression}): shouldRun=${shouldRun}`);
        return shouldRun;
      }
      
      // Check interval
      if (trigger.intervalMinutes) {
        const lastTriggered = trigger.lastTriggeredAt 
          ? new Date(trigger.lastTriggeredAt) 
          : null;
        const timeSinceLastRun = lastTriggered 
          ? Math.round((now.getTime() - lastTriggered.getTime()) / 1000 / 60 * 10) / 10
          : 'never';
        const shouldRun = shouldRunIntervalNow(trigger.intervalMinutes, lastTriggered);
        
        console.log(`[Cron Scheduler] Trigger ${trigger.id} (interval: ${trigger.intervalMinutes}m): ` +
          `lastTriggered=${lastTriggered?.toISOString() || 'never'}, ` +
          `timeSinceLastRun=${timeSinceLastRun}m, shouldRun=${shouldRun}`);
        
        return shouldRun;
      }
      
      return false;
    });

    console.log(`[Cron Scheduler] ${triggersToRun.length} triggers due to run`);

    if (triggersToRun.length === 0) {
      return NextResponse.json({ 
        success: true, 
        processed: 0,
        checked: triggers.length,
        message: 'No triggers due to run right now'
      });
    }

    // Execute each trigger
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
          `[Cron Scheduler] Executing: ${trigger.prophecy.name} in ${trigger.environment.name}`
        );

        const executionStartTime = new Date();
        await emitProphecyRunRequested({
          prophecyId: trigger.prophecyId,
          workspaceId: trigger.prophecy.workspaceId,
          environmentId: trigger.environmentId,
          triggerType: 'schedule',
          isTestRun: false,
          triggerMetadata: {
            triggerId: trigger.id,
            scheduledAt: executionStartTime.toISOString(),
            cronExpression: trigger.cronExpression,
            intervalMinutes: trigger.intervalMinutes,
          },
        });
        await prisma.prophecyTrigger.update({
          where: { id: trigger.id },
          data: {
            lastTriggeredAt: executionStartTime,
            triggerCount: { increment: 1 },
          },
        });

        results.push({
          triggerId: trigger.id,
          prophecyName: trigger.prophecy.name,
          environment: trigger.environment.name,
          success: true,
        });
        console.log(`[Cron Scheduler] ${trigger.prophecy.name}: queued`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`[Cron Scheduler] Error running ${trigger.prophecy.name}:`, errorMessage);
        
        results.push({
          triggerId: trigger.id,
          prophecyName: trigger.prophecy.name,
          environment: trigger.environment.name,
          success: false,
          error: errorMessage,
        });
      }
    }

    const successCount = results.filter(r => r.success).length;
    console.log(`[Cron Scheduler] Completed: ${successCount}/${results.length} successful`);

    return NextResponse.json({
      success: true,
      processed: triggersToRun.length,
      successful: successCount,
      failed: results.length - successCount,
      results,
    });
  } catch (error) {
    console.error('[Cron Scheduler] Fatal error:', error);
    return NextResponse.json(
      { error: 'Scheduler failed', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}


import { inngest } from './client';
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
 * Scheduled prophecy runner - runs every 5 minutes
 * Checks all enabled schedule triggers and executes those that are due
 */
export const scheduledProphecyRunner = inngest.createFunction(
  {
    id: 'scheduled-prophecy-runner',
    name: 'Scheduled Prophecy Runner',
    // Retry configuration
    retries: 0, // Don't retry the scheduler itself
  },
  { cron: '*/5 * * * *' }, // Run every 5 minutes
  async ({ step, logger }) => {
    // Step 1: Get all enabled schedule triggers
    const triggers = await step.run('get-due-schedules', async () => {
      return prisma.prophecyTrigger.findMany({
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
    });

    if (triggers.length === 0) {
      logger.info('No scheduled triggers to process');
      return { processed: 0 };
    }

    logger.info(`Found ${triggers.length} schedule triggers to check`);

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
      logger.info('No triggers due to run right now');
      return { processed: 0, checked: triggers.length };
    }

    logger.info(`${triggersToRun.length} triggers due to run`);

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
        await step.run(
          `emit-${trigger.prophecyId}-${trigger.environmentId}`,
          async () => {
            logger.info(
              `Emitting prophecy/run.requested for scheduled: ${trigger.prophecy.name} in ${trigger.environment.name}`
            );
            await emitProphecyRunRequested({
              prophecyId: trigger.prophecyId,
              workspaceId: trigger.prophecy.workspaceId,
              environmentId: trigger.environmentId,
              triggerType: 'schedule',
              isTestRun: false,
              triggerMetadata: {
                triggerId: trigger.id,
                scheduledAt: new Date().toISOString(),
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
            return { emitted: true };
          }
        );
        results.push({
          triggerId: trigger.id,
          prophecyName: trigger.prophecy.name,
          environment: trigger.environment.name,
          success: true,
        });
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.error(`Failed to emit for trigger ${trigger.id}: ${errorMessage}`);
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
    logger.info(`Completed: ${successCount}/${results.length} prophecies executed successfully`);

    return {
      processed: results.length,
      successful: successCount,
      failed: results.length - successCount,
      results,
    };
  }
);

/**
 * Event-triggered prophecy runner
 * Handles external events from integrations (Stripe, GitHub, etc.)
 */
export const eventTriggeredProphecyRunner = inngest.createFunction(
  {
    id: 'event-triggered-prophecy-runner',
    name: 'Event Triggered Prophecy Runner',
    retries: 3,
  },
  { event: 'prpht/external.event.received' },
  async ({ event, step, logger }) => {
    const { externalEventId, provider, eventType, environmentId } = event.data;

    // Find triggers that match this event
    const triggers = await step.run('find-matching-triggers', async () => {
      return prisma.prophecyTrigger.findMany({
        where: {
          triggerType: 'event',
          eventSource: provider,
          eventTypes: { has: eventType },
          environmentId, // Match the environment the event came from
          isEnabled: true,
          prophecy: {
            status: 'active',
          },
        },
        include: {
          prophecy: {
            select: { id: true, name: true, workspaceId: true },
          },
          environment: {
            select: { id: true, name: true, slug: true },
          },
        },
      });
    });

    if (triggers.length === 0) {
      logger.info(`No triggers match event: ${provider}/${eventType}`);
      return { processed: 0 };
    }

    logger.info(`Found ${triggers.length} triggers matching ${provider}/${eventType}`);

    // Get the external event payload
    const externalEvent = await step.run('get-event-payload', async () => {
      return prisma.externalEvent.findUnique({
        where: { id: externalEventId },
        select: { payload: true },
      });
    });

    const results: Array<{ triggerId: string; success: boolean; error?: string }> = [];
    for (const trigger of triggers) {
      try {
        await step.run(`emit-${trigger.prophecyId}`, async () => {
          await emitProphecyRunRequested({
            prophecyId: trigger.prophecyId,
            workspaceId: trigger.prophecy.workspaceId,
            environmentId: trigger.environmentId,
            triggerType: 'webhook',
            isTestRun: false,
            triggerMetadata: {
              triggerId: trigger.id,
              externalEventId,
              provider,
              eventType,
              payload: externalEvent?.payload,
            },
          });
          await prisma.prophecyTrigger.update({
            where: { id: trigger.id },
            data: {
              lastTriggeredAt: new Date(),
              triggerCount: { increment: 1 },
            },
          });
          return { emitted: true };
        });
        results.push({ triggerId: trigger.id, success: true });
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.error(`Failed to emit for trigger ${trigger.id}: ${errorMessage}`);
        results.push({ triggerId: trigger.id, success: false, error: errorMessage });
      }
    }

    return {
      processed: results.length,
      successful: results.filter((r) => r.success).length,
      results,
    };
  }
);

/**
 * Credential expiration checker - runs daily at 9am UTC
 * Sends warning emails for credentials expiring within 7 days
 */
export const credentialExpirationChecker = inngest.createFunction(
  {
    id: 'credential-expiration-checker',
    name: 'Credential Expiration Checker',
    retries: 1,
  },
  { cron: '0 9 * * *' }, // Run daily at 9am UTC
  async ({ step, logger }) => {
    // Import email function dynamically to avoid circular deps
    const { sendIntegrationExpiringEmail } = await import('@/lib/email');

    // Find credentials expiring within the next 7 days
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const expiringCredentials = await step.run('find-expiring-credentials', async () => {
      return prisma.integrationCredential.findMany({
        where: {
          expiresAt: {
            not: null,
            lte: sevenDaysFromNow,
            gt: new Date(), // Not already expired
          },
          status: 'active',
        },
        include: {
          integrationAccount: {
            select: { id: true, displayName: true, provider: true },
          },
          environment: {
            select: { id: true, name: true },
          },
          workspace: {
            select: {
              id: true,
              memberships: {
                where: { role: { in: ['owner', 'admin'] } },
                include: { user: { select: { email: true } } },
              },
            },
          },
        },
      });
    });

    if (expiringCredentials.length === 0) {
      logger.info('No credentials expiring soon');
      return { notified: 0 };
    }

    logger.info(`Found ${expiringCredentials.length} credentials expiring within 7 days`);

    let notifiedCount = 0;

    for (const credential of expiringCredentials) {
      const expiresAtDate = new Date(credential.expiresAt!);
      const daysUntilExpiry = Math.ceil(
        (expiresAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      );

      // Only notify at specific intervals: 7 days, 3 days, 1 day
      const shouldNotify = daysUntilExpiry === 7 || daysUntilExpiry === 3 || daysUntilExpiry === 1;
      
      if (!shouldNotify) continue;

      // Send to all workspace admins
      for (const membership of credential.workspace.memberships) {
        try {
          await step.run(
            `notify-${credential.id}-${membership.user.email}`,
            async () => {
              await sendIntegrationExpiringEmail(membership.user.email, {
                integrationName: credential.integrationAccount.displayName,
                integrationId: credential.integrationAccount.id,
                provider: credential.integrationAccount.provider,
                environmentName: credential.environment.name,
                expiresAt: expiresAtDate,
                daysUntilExpiry,
              });
              return true;
            }
          );
          notifiedCount++;
        } catch (error) {
          logger.error(`Failed to notify ${membership.user.email}:`, { error });
        }
      }
    }

    return { 
      checked: expiringCredentials.length,
      notified: notifiedCount,
    };
  }
);

/**
 * Daily summary email sender - runs daily at 8am UTC
 * Sends summary of previous day's activity to workspace admins
 */
export const dailySummaryEmailer = inngest.createFunction(
  {
    id: 'daily-summary-emailer',
    name: 'Daily Summary Emailer',
    retries: 1,
  },
  { cron: '0 8 * * *' }, // Run daily at 8am UTC
  async ({ step, logger }) => {
    const { sendDailySummaryEmail } = await import('@/lib/email');

    // Get all active workspaces with admin notification enabled
    const workspaces = await step.run('get-workspaces', async () => {
      return prisma.workspace.findMany({
        where: { isActive: true },
        include: {
          memberships: {
            where: { role: { in: ['owner', 'admin'] } },
            include: { user: { select: { email: true } } },
          },
          prophecies: {
            where: { status: 'active' },
            select: { id: true },
          },
        },
      });
    });

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let sentCount = 0;

    for (const workspace of workspaces) {
      // Skip workspaces with no active prophecies
      if (workspace.prophecies.length === 0) continue;

      // Get run stats for yesterday
      const stats = await step.run(`get-stats-${workspace.id}`, async () => {
        const runs = await prisma.prophecyRun.findMany({
          where: {
            workspaceId: workspace.id,
            isTestRun: false,
            startedAt: {
              gte: yesterday,
              lt: today,
            },
          },
          include: {
            prophecy: { select: { name: true } },
          },
        });

        const totalRuns = runs.length;
        const successfulRuns = runs.filter(r => r.status === 'success').length;
        const failedRuns = runs.filter(r => r.status === 'failed').length;

        // Group by prophecy for top prophecies
        const prophecyStats = new Map<string, { name: string; runs: number; successes: number }>();
        for (const run of runs) {
          const existing = prophecyStats.get(run.prophecyId) || { name: run.prophecy.name, runs: 0, successes: 0 };
          existing.runs++;
          if (run.status === 'success') existing.successes++;
          prophecyStats.set(run.prophecyId, existing);
        }

        const topProphecies = Array.from(prophecyStats.values())
          .sort((a, b) => b.runs - a.runs)
          .slice(0, 5)
          .map(p => ({
            name: p.name,
            runs: p.runs,
            successRate: p.runs > 0 ? Math.round((p.successes / p.runs) * 100) : 100,
          }));

        // Get recent failures
        const recentFailures = runs
          .filter(r => r.status === 'failed')
          .slice(0, 3)
          .map(r => ({
            prophecyName: r.prophecy.name,
            error: r.errorMessage || 'Unknown error',
            time: r.startedAt,
          }));

        return {
          totalRuns,
          successfulRuns,
          failedRuns,
          activeProphecies: workspace.prophecies.length,
          topProphecies,
          recentFailures,
        };
      });

      // Skip if no runs yesterday
      if (stats.totalRuns === 0) continue;

      // Send to all admins
      for (const membership of workspace.memberships) {
        try {
          await step.run(
            `send-summary-${workspace.id}-${membership.user.email}`,
            async () => {
              // Convert serialized dates back to Date objects
              const emailData = {
                workspaceName: workspace.name,
                date: yesterday,
                totalRuns: stats.totalRuns,
                successfulRuns: stats.successfulRuns,
                failedRuns: stats.failedRuns,
                activeProphecies: stats.activeProphecies,
                topProphecies: stats.topProphecies,
                recentFailures: stats.recentFailures.map(f => ({
                  ...f,
                  time: new Date(f.time),
                })),
              };
              await sendDailySummaryEmail(membership.user.email, emailData);
              return true;
            }
          );
          sentCount++;
        } catch (error) {
          logger.error(`Failed to send summary to ${membership.user.email}:`, { error });
        }
      }
    }

    logger.info(`Sent ${sentCount} daily summary emails`);
    return { sent: sentCount };
  }
);

// Export all functions for the Inngest serve handler
export const functions = [
  scheduledProphecyRunner,
  eventTriggeredProphecyRunner,
  credentialExpirationChecker,
  dailySummaryEmailer,
];

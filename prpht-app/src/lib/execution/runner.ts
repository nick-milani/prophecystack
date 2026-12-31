/**
 * Prophecy Execution Runner
 * 
 * Orchestrates the execution of prophecies.
 * Handles step sequencing, parallel execution, and error recovery.
 */

import { prisma } from '@/lib/db/prisma';
import { executeStep, buildExecutionContext, ExecutionResult, LogEntry } from './sandbox';
import { sendProphecyFailureEmail } from '@/lib/email';
import { randomUUID } from 'crypto';
import { incrementProviderSuccessCount } from '@/lib/ai/integration-providers';

/**
 * Mark integration providers as verified after a successful prophecy run.
 * This helps build confidence in provider configurations.
 */
async function markProvidersVerifiedFromRun(workspaceId: string, prophecyId: string): Promise<void> {
  try {
    // Find integrations used by this workspace
    const integrations = await prisma.integrationAccount.findMany({
      where: { 
        workspaceId,
        isActive: true,
        credentials: {
          some: { status: 'active' },
        },
      },
      select: { provider: true },
    });
    
    // Mark each provider as verified
    for (const integration of integrations) {
      await incrementProviderSuccessCount(integration.provider);
    }
  } catch (error) {
    // Don't fail the run if provider verification fails
    console.error('[Runner] Failed to mark providers verified:', error);
  }
}

// Sanitize data for Prisma - converts undefined to null (Prisma doesn't allow undefined in arrays)
const sanitizeForPrisma = (value: unknown): unknown => {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(sanitizeForPrisma);
  if (value !== null && typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      sanitized[k] = sanitizeForPrisma(v);
    }
    return sanitized;
  }
  return value;
};

export interface RunOptions {
  prophecyId: string;
  workspaceId: string;
  environmentId?: string;
  userId?: string;
  triggerType: 'manual' | 'schedule' | 'webhook' | 'test';
  isTestRun?: boolean;
  /** When set, use this existing run (created by API) instead of creating a new one. */
  runId?: string;
  stepIds?: string[];
  testInput?: Record<string, unknown>;
  triggerMetadata?: Record<string, unknown>;
}

export interface RunResult {
  runId: string;
  status: 'success' | 'failed' | 'partial';
  stepResults: StepRunResult[];
  totalDurationMs: number;
  error?: string;
  outputs?: Record<string, unknown>;
}

export interface StepRunResult {
  stepId: string;
  stepName: string;
  status: 'success' | 'failed' | 'skipped';
  output?: unknown;
  logs: LogEntry[];
  durationMs: number;
  error?: string;
  jumpTo?: string; // If set, execution should jump to this step
}

// Loop protection constants
const DEFAULT_MAX_ITERATIONS_PER_STEP = 100;
const DEFAULT_MAX_TOTAL_STEP_EXECUTIONS = 1000;

/**
 * Execute a prophecy
 */
export async function runProphecy(options: RunOptions): Promise<RunResult> {
  const startTime = Date.now();
  const stepResults: StepRunResult[] = [];

  // Get the prophecy and its steps
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: options.prophecyId,
      workspaceId: options.workspaceId,
    },
    include: {
      steps: {
        where: { isEnabled: true },
        orderBy: { stepOrder: 'asc' },
      },
    },
  });

  if (!prophecy) {
    throw new Error('Prophecy not found');
  }

  // Check if prophecy is paused (skip check for test runs - allow testing paused prophecies)
  if (!options.isTestRun && prophecy.status === 'paused') {
    throw new Error('Prophecy is paused and cannot be executed');
  }

  // For test runs: allow draft, active, or paused status (draft prophecies need to be testable)
  // For non-test runs: only allow active or paused
  if (options.isTestRun) {
    // Test runs can execute draft, active, or paused prophecies
    if (prophecy.status !== 'draft' && prophecy.status !== 'active' && prophecy.status !== 'paused') {
      throw new Error(`Prophecy status is '${prophecy.status}' and cannot be executed`);
    }
  } else {
    // Non-test runs can only execute active or paused prophecies
    if (prophecy.status !== 'active' && prophecy.status !== 'paused') {
      throw new Error(`Prophecy status is '${prophecy.status}' and cannot be executed`);
    }
  }

  let stepsToRun = prophecy.steps;
  if (options.stepIds && options.stepIds.length > 0) {
    stepsToRun = prophecy.steps.filter(s => options.stepIds!.includes(s.id));
  }

  let run: { id: string; prophecyId: string; workspaceId: string; environmentId: string | null; createdByUserId: string | null; triggerType: string; triggerMetadata: unknown; isTestRun: boolean };
  if (options.runId) {
    const existing = await prisma.prophecyRun.findUnique({
      where: { id: options.runId },
    });
    if (!existing) throw new Error(`Run not found: ${options.runId}`);
    if (existing.prophecyId !== options.prophecyId || existing.workspaceId !== options.workspaceId) {
      throw new Error('Run does not match prophecy/workspace');
    }
    if (existing.status !== 'pending') {
      throw new Error(`Run ${options.runId} is not pending (status: ${existing.status})`);
    }
    run = existing as typeof run;
  } else {
    run = await prisma.prophecyRun.create({
      data: {
        id: randomUUID(),
        prophecyId: options.prophecyId,
        workspaceId: options.workspaceId,
        environmentId: options.environmentId || null,
        createdByUserId: options.userId || null,
        triggerType: options.triggerType,
        triggerMetadata: options.triggerMetadata as any || undefined,
        isTestRun: options.isTestRun ?? false,
        status: 'pending',
      },
    });
  }

  // Loop/iteration tracking for jump support
  const stepIterations: Record<string, number> = {};
  let totalStepExecutions = 0;

  try {
    // Update run status to running
    await prisma.prophecyRun.update({
      where: { id: run.id },
      data: { status: 'running' },
    });

    // Group steps by parallelGroupId for parallel execution
    const stepGroups = groupStepsByParallel(stepsToRun);
    
    // Create a map for quick step lookup by name
    const stepsByName = new Map(stepsToRun.map(s => [s.stepName, s]));
    const stepIndexByName = new Map(stepGroups.flatMap((g, gi) => 
      g.steps.map((s, si) => [s.stepName, { groupIndex: gi, stepIndex: si }])
    ));

    // Execute each group with jump support
    let currentGroupIndex = 0;
    
    while (currentGroupIndex < stepGroups.length) {
      const group = stepGroups[currentGroupIndex];
      let jumpTarget: string | null = null;
      
      // Check total execution limit
      if (totalStepExecutions >= DEFAULT_MAX_TOTAL_STEP_EXECUTIONS) {
        throw new Error(
          `Max total step executions (${DEFAULT_MAX_TOTAL_STEP_EXECUTIONS}) reached. ` +
          `This prevents runaway workflows.`
        );
      }

      if (group.isParallel) {
        // Execute steps in parallel (jumps not supported from parallel steps)
        // All parallel steps run to completion regardless of individual failures
        const parallelResults = await Promise.all(
          group.steps.map(step => {
            stepIterations[step.stepName] = (stepIterations[step.stepName] || 0) + 1;
            totalStepExecutions++;
            return executeProphecyStep(step, run.id, options, {
              stepIterations,
              totalStepExecutions,
              maxIterationsPerStep: DEFAULT_MAX_ITERATIONS_PER_STEP,
              maxTotalStepExecutions: DEFAULT_MAX_TOTAL_STEP_EXECUTIONS,
            });
          })
        );
        stepResults.push(...parallelResults);

        // Track which parallel steps failed - subsequent steps will fail if they depend on these
        const failedParallelSteps = parallelResults.filter(r => r.status === 'failed');
        if (failedParallelSteps.length > 0) {
          console.log(`[Runner] ${failedParallelSteps.length} parallel step(s) failed: ${failedParallelSteps.map(s => s.stepName).join(', ')}`);
          // Continue to next group - subsequent steps will fail if they try to access 
          // data from failed steps (buildExecutionContext only includes successful step outputs)
        }
        
        // Check for jumps (warn if multiple parallel steps try to jump)
        const jumps = parallelResults.filter(r => r.jumpTo);
        if (jumps.length > 1) {
          console.warn('Multiple parallel steps attempted to jump - using first jump target');
        }
        if (jumps.length > 0) {
          jumpTarget = jumps[0].jumpTo!;
        }
      } else {
        // Execute step sequentially
        const step = group.steps[0];
        
        // Track iteration for this step
        stepIterations[step.stepName] = (stepIterations[step.stepName] || 0) + 1;
        totalStepExecutions++;
        
        // Check iteration limit for this specific step
        if (stepIterations[step.stepName] > DEFAULT_MAX_ITERATIONS_PER_STEP) {
          throw new Error(
            `Max iterations (${DEFAULT_MAX_ITERATIONS_PER_STEP}) reached for step "${step.stepName}". ` +
            `This prevents infinite loops.`
          );
        }
        
        const result = await executeProphecyStep(step, run.id, options, {
          stepIterations,
          totalStepExecutions,
          maxIterationsPerStep: DEFAULT_MAX_ITERATIONS_PER_STEP,
          maxTotalStepExecutions: DEFAULT_MAX_TOTAL_STEP_EXECUTIONS,
        });
        stepResults.push(result);

        if (result.status === 'failed') {
          break;
        }
        
        jumpTarget = result.jumpTo || null;
      }
      
      // Handle jump instruction
      if (jumpTarget) {
        const targetInfo = stepIndexByName.get(jumpTarget);
        if (targetInfo) {
          console.log(`[Runner] Jumping to step "${jumpTarget}" (group ${targetInfo.groupIndex})`);
          currentGroupIndex = targetInfo.groupIndex;
          continue; // Don't increment, we're jumping
        } else {
          console.warn(`[Runner] Jump target "${jumpTarget}" not found, continuing normally`);
        }
      }
      
      currentGroupIndex++;
    }

    // Determine overall status
    const hasFailures = stepResults.some(r => r.status === 'failed');
    const allSuccess = stepResults.every(r => r.status === 'success');
    const overallStatus = allSuccess ? 'success' : hasFailures ? 'failed' : 'partial';
    const errorMessage = hasFailures
      ? stepResults.find(r => r.error)?.error || 'One or more steps failed'
      : null;

    // Aggregate outputs from all steps for the run record
    // This makes outputs accessible via the API for mobile/desktop display
    const aggregatedOutputs: Record<string, unknown> = {};
    for (const result of stepResults) {
      if (result.output !== undefined) {
        aggregatedOutputs[result.stepName] = result.output;
      }
    }

    // Update run record with aggregated outputs
    await prisma.prophecyRun.update({
      where: { id: run.id },
      data: {
        status: overallStatus,
        completedAt: new Date(),
        errorMessage,
        outputs: sanitizeForPrisma(aggregatedOutputs) as any,
      },
    });

    // Send notifications if not a test run
    if (!options.isTestRun) {
      if (hasFailures && errorMessage) {
        await notifyOnFailure(
          prophecy,
          run.id,
          errorMessage,
          options.environmentId
        );
      } else if (allSuccess) {
        // Send success push notification only for scheduled/webhook runs (not manual)
        // Users don't need a notification for runs they manually triggered
        if (options.triggerType !== 'manual') {
          // Use extractRunContent to find the best display content from all steps
          // This properly extracts template output and filters out notification delivery messages
          const { extractRunContent } = await import('@/lib/run-output-parser');
          
          // Build outputs object from step results
          const outputs: Record<string, unknown> = {};
          for (const result of stepResults) {
            if (result.output !== undefined) {
              outputs[result.stepName] = result.output;
            }
          }
          
          // Build steps array for extractRunContent
          const steps = stepResults.map(result => ({
            stepName: result.stepName,
            outputData: result.output,
          }));
          
          const extracted = extractRunContent(outputs, steps);
          
          // Use the extracted headline, or fall back to prophecy name
          const headline = extracted.headline && extracted.headline !== 'Run completed'
            ? extracted.headline
            : `${prophecy.name} completed successfully`;
          
          await notifyOnSuccess(prophecy, run.id, headline);
        }
        
        // Mark integration providers as verified on successful run
        await markProvidersVerifiedFromRun(prophecy.workspaceId, prophecy.id);
      }
    }

    return {
      runId: run.id,
      status: overallStatus,
      stepResults,
      totalDurationMs: Date.now() - startTime,
    };

  } catch (error) {
    // Handle unexpected errors
    const errorMessage = error instanceof Error ? error.message : String(error);

    await prisma.prophecyRun.update({
      where: { id: run.id },
      data: {
        status: 'failed',
        completedAt: new Date(),
        errorMessage,
      },
    });

    // Send failure notification if not a test run
    if (!options.isTestRun) {
      await notifyOnFailure(
        prophecy,
        run.id,
        errorMessage,
        options.environmentId
      );
    }

    return {
      runId: run.id,
      status: 'failed',
      stepResults,
      totalDurationMs: Date.now() - startTime,
      error: errorMessage,
    };
  }
}

/**
 * Send failure notification to workspace admins
 */
async function notifyOnFailure(
  prophecy: { id: string; name: string; workspaceId: string; createdByUserId?: string | null; settings?: unknown },
  runId: string,
  errorMessage: string,
  environmentId?: string
): Promise<void> {
  try {
    // Get environment name
    let environmentName = 'Unknown';
    if (environmentId) {
      const environment = await prisma.environment.findUnique({
        where: { id: environmentId },
        select: { name: true },
      });
      environmentName = environment?.name || 'Unknown';
    }

    // Count consecutive failures for this prophecy
    const recentRuns = await prisma.prophecyRun.findMany({
      where: {
        prophecyId: prophecy.id,
        isTestRun: false,
      },
      orderBy: { startedAt: 'desc' },
      take: 10,
      select: { status: true },
    });

    let consecutiveFailures = 0;
    for (const run of recentRuns) {
      if (run.status === 'failed') {
        consecutiveFailures++;
      } else {
        break;
      }
    }

    // Get workspace admins/owners to notify
    const workspaceMembers = await prisma.workspaceMembership.findMany({
      where: {
        workspaceId: prophecy.workspaceId,
        role: { in: ['owner', 'admin'] },
      },
      include: {
        user: { select: { id: true, email: true } },
      },
    });

    // Send email and push notification to each admin
    for (const member of workspaceMembers) {
      try {
        await sendProphecyFailureEmail(member.user.email, {
          prophecyName: prophecy.name,
          prophecyId: prophecy.id,
          environmentName,
          errorMessage,
          runId,
          failedAt: new Date(),
          consecutiveFailures,
        });
        
        // Send mobile push notification
        const prophecySettings = prophecy.settings as Record<string, unknown> | null;
        const prophecyIcon = prophecySettings?.icon as string | undefined;
        
        const { sendPushToUser, prophecyErrorNotification } = await import('@/lib/push/apns');
        await sendPushToUser(member.user.id, prophecyErrorNotification(
          prophecy.name,
          prophecy.id,
          errorMessage,
          prophecyIcon
        ));
      } catch (emailError) {
        console.error(`Failed to send failure notification to ${member.user.email}:`, emailError);
      }
    }
  } catch (error) {
    // Don't let notification failures break the execution flow
    console.error('Failed to send failure notifications:', error);
  }
}

/**
 * Send success notification to prophecy creator (mobile push)
 */
async function notifyOnSuccess(
  prophecy: { id: string; name: string; workspaceId: string; createdByUserId?: string | null; settings?: unknown },
  runId: string,
  headline: string
): Promise<void> {
  try {
    if (!prophecy.createdByUserId) return;
    
    // Get prophecy icon from settings
    const settings = prophecy.settings as Record<string, unknown> | null;
    const prophecyIcon = settings?.icon as string | undefined;
    
    const { sendPushToUser, prophecyResultNotification } = await import('@/lib/push/apns');
    await sendPushToUser(prophecy.createdByUserId, prophecyResultNotification(
      prophecy.name,
      prophecy.id,
      headline,
      prophecyIcon
    ));
  } catch (error) {
    // Don't let notification failures break the execution flow
    console.error('Failed to send success push notification:', error);
  }
}

/**
 * Execute a single prophecy step
 */
async function executeProphecyStep(
  step: { id: string; stepName: string; code: string; language: string; stepOrder: number },
  runId: string,
  options: RunOptions,
  loopContext?: {
    stepIterations: Record<string, number>;
    totalStepExecutions: number;
    maxIterationsPerStep?: number;
    maxTotalStepExecutions?: number;
  }
): Promise<StepRunResult> {
  const startTime = Date.now();

  // Create step run record
  const stepRun = await prisma.prophecyRunStep.create({
    data: {
      id: randomUUID(),
      prophecyRunId: runId,
      prophecyStepId: step.id,
      stepOrder: step.stepOrder,
      stepName: step.stepName,
      status: 'running',
    },
  });

  try {
    // Build execution context with loop tracking
    console.log('[runProphecy] Building context for step', step.id, 'with testInput:', options.testInput ? JSON.stringify(options.testInput).substring(0, 100) : 'NONE');
    const context = await buildExecutionContext(
      options.prophecyId,
      runId,
      step.id,
      options.workspaceId,
      options.isTestRun ?? false,
      options.environmentId,
      options.testInput,
      loopContext
    );

    // Execute the step
    const result = await executeStep(step.code, step.language, context);

    // Check for HTTP error status codes (4xx, 5xx) in logs - these should count as failures
    // Look for patterns like "API returned 403", "status: 404", "500 error", etc.
    let hasHttpError = false;
    let httpErrorCode: string | null = null;
    const httpErrorPattern = /\b(4\d{2}|5\d{2})\b/; // Matches 400-499 and 500-599
    
    for (const log of result.logs) {
      if (log.message) {
        // Check for explicit HTTP error patterns
        const errorMatch = log.message.match(/(?:API returned|status|HTTP|error|failed).*?(\b(4\d{2}|5\d{2})\b)/i);
        if (errorMatch) {
          hasHttpError = true;
          httpErrorCode = errorMatch[1];
          console.log(`[Runner] Detected HTTP error ${httpErrorCode} in logs - marking step as failed`);
          break;
        }
        
        // Also check for standalone 4xx/5xx codes in error context
        // (e.g., "403", "404 Not Found", "500 Internal Server Error")
        if (log.level === 'error' || log.message.toLowerCase().includes('error') || log.message.toLowerCase().includes('failed')) {
          const codeMatch = log.message.match(httpErrorPattern);
          if (codeMatch) {
            const code = codeMatch[0];
            // Only treat as failure if it's clearly an HTTP status code (not part of other numbers)
            // Check if it's preceded/followed by HTTP-related context
            const httpContext = /(?:status|code|http|api|response|request|endpoint|url).*?(\b(4\d{2}|5\d{2})\b)/i;
            if (httpContext.test(log.message) || 
                log.message.includes(` ${code} `) || 
                log.message.includes(` ${code}:`) ||
                log.message.includes(` ${code}`) && (log.message.includes('Forbidden') || log.message.includes('Not Found') || log.message.includes('Server Error') || log.message.includes('Bad Request'))) {
              hasHttpError = true;
              httpErrorCode = code;
              console.log(`[Runner] Detected HTTP error ${httpErrorCode} in logs - marking step as failed`);
              break;
            }
          }
        }
      }
    }

    // Process notification logs - create DB records for notifications
    for (const log of result.logs) {
      if (log.message && log.message.startsWith('[NOTIFY_USER]')) {
        try {
          const jsonStr = log.message.substring('[NOTIFY_USER]'.length).trim();
          const notification = JSON.parse(jsonStr);
          
          if (options.userId) { // Only create if user ID is known
            // Fetch prophecy info for notification enrichment
            const prophecyInfo = await prisma.prophecy.findUnique({
              where: { id: options.prophecyId },
              select: { id: true, name: true, settings: true },
            });
            
            // Get prophecy icon from settings
            const prophecySettings = prophecyInfo?.settings as Record<string, unknown> | null;
            const prophecyIcon = prophecySettings?.icon as string | undefined;
            
            // Merge prophecy info into notification data
            const enrichedData = {
              ...notification.data,
              prophecyId: options.prophecyId,
              prophecyName: prophecyInfo?.name || 'Prophecy',
              prophecyIcon: prophecyIcon || '🔮', // Default to crystal ball
              runId,
            };
            
            await prisma.notification.create({
              data: {
                userId: options.userId,
                title: notification.title,
                message: notification.message,
                type: notification.type || 'info',
                data: sanitizeForPrisma(enrichedData) as any,
                isRead: false,
              }
            });
            console.log('[Runner] Created notification record for user', options.userId);
          } else {
            console.warn('[Runner] Cannot create notification: User ID not available in context');
          }
        } catch (e) {
          console.error('[Runner] Failed to process notification log:', e);
        }
      }
    }

    // If HTTP error detected, mark step as failed
    const finalSuccess = result.success && !hasHttpError;
    const finalError = hasHttpError 
      ? (result.error || `API returned HTTP ${httpErrorCode} - request failed`)
      : result.error;

    // Update step run record
    // Sanitize output and logs - Prisma doesn't allow undefined in arrays/objects
    await prisma.prophecyRunStep.update({
      where: { id: stepRun.id },
      data: {
        status: finalSuccess ? 'success' : 'failed',
        completedAt: new Date(),
        durationMs: result.durationMs,
        outputData: sanitizeForPrisma(result.output) as any,
        errorMessage: finalError || null,
        logs: sanitizeForPrisma(result.logs) as any,
      },
    });

    // Update the workflow step's validation status
    await prisma.prophecyStep.update({
      where: { id: step.id },
      data: {
        validationStatus: finalSuccess ? 'validated' : 'failed',
        lastTestedAt: new Date(),
      },
    });

    return {
      stepId: step.id,
      stepName: step.stepName,
      status: finalSuccess ? 'success' : 'failed',
      output: result.output,
      logs: result.logs,
      durationMs: result.durationMs,
      error: finalError,
      jumpTo: result.jumpTo, // Pass through jump instruction
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const durationMs = Date.now() - startTime;

    await prisma.prophecyRunStep.update({
      where: { id: stepRun.id },
      data: {
        status: 'failed',
        completedAt: new Date(),
        durationMs,
        errorMessage,
      },
    });

    return {
      stepId: step.id,
      stepName: step.stepName,
      status: 'failed',
      logs: [],
      durationMs,
      error: errorMessage,
      jumpTo: undefined,
    };
  }
}

/**
 * Group steps by parallel execution
 */
function groupStepsByParallel(
  steps: Array<{ id: string; parallelGroupId: string | null; stepName: string; code: string; language: string; stepOrder: number }>
): Array<{ isParallel: boolean; steps: typeof steps }> {
  const groups: Array<{ isParallel: boolean; steps: typeof steps }> = [];
  let currentGroup: typeof steps = [];
  let currentGroupId: string | null = null;

  for (const step of steps) {
    if (step.parallelGroupId) {
      if (step.parallelGroupId === currentGroupId) {
        currentGroup.push(step);
      } else {
        if (currentGroup.length > 0) {
          groups.push({
            isParallel: currentGroup.length > 1,
            steps: currentGroup,
          });
        }
        currentGroup = [step];
        currentGroupId = step.parallelGroupId;
      }
    } else {
      if (currentGroup.length > 0) {
        groups.push({
          isParallel: currentGroup.length > 1,
          steps: currentGroup,
        });
        currentGroup = [];
        currentGroupId = null;
      }
      groups.push({ isParallel: false, steps: [step] });
    }
  }

  if (currentGroup.length > 0) {
    groups.push({
      isParallel: currentGroup.length > 1,
      steps: currentGroup,
    });
  }

  return groups;
}

/**
 * Run a single step for testing
 */
export async function testStep(
  stepId: string,
  prophecyId: string,
  workspaceId: string,
  userId: string,
  testInput?: Record<string, unknown>,
  environmentId?: string
): Promise<StepRunResult> {
  const step = await prisma.prophecyStep.findFirst({
    where: {
      id: stepId,
      prophecyId,
      prophecy: { workspaceId },
    },
  });

  if (!step) {
    throw new Error('Step not found');
  }

  // Create a test run with testInput
  console.log('[testStep] Calling runProphecy with testInput:', testInput ? JSON.stringify(testInput).substring(0, 100) : 'NONE');
  const result = await runProphecy({
    prophecyId,
    workspaceId,
    environmentId,
    userId,
    triggerType: 'test',
    isTestRun: true,
    stepIds: [stepId],
    testInput,
  });

  return result.stepResults[0] || {
    stepId,
    stepName: step.stepName,
    status: 'failed',
    logs: [],
    durationMs: 0,
    error: 'Step execution failed to produce a result',
  };
}

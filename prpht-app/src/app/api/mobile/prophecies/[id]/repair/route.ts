import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { createClaudeOrchestrator } from '@/lib/ai/claude-sdk/orchestrator/claude-orchestrator';
import { ToolExecutorContext } from '@/lib/ai/tool-executor';
import { SystemContext } from '@/lib/ai/claude-sdk/agents/types';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';

const repairSchema = z.object({
  runId: z.string().optional(), // Specific failed run to repair
});

/**
 * Summarize verbose agent output into a brief, user-friendly TLDR
 */
async function summarizeForMobile(
  prophecyName: string,
  errorMessage: string,
  agentResponse: string,
  wasRepaired: boolean,
  actionsTaken: string[]
): Promise<{ summary: string; suggestion: string; issueType: string }> {
  const anthropic = new Anthropic();
  
  const prompt = `You are summarizing an AI repair attempt for a mobile app user. Be extremely brief and friendly.

Prophecy: "${prophecyName}"
Original Error: ${errorMessage}
Repair Succeeded: ${wasRepaired}
Actions Attempted: ${actionsTaken.length > 0 ? actionsTaken.join(', ') : 'None'}

Agent's Full Response:
${agentResponse.slice(0, 1500)}

Respond with JSON only:
{
  "summary": "1-2 sentence TLDR of what happened. Use simple language, no technical jargon.",
  "suggestion": "One actionable next step the user can take (not 'go to desktop'). Examples: 'Check your email settings', 'The issue may resolve on its own', 'Try running again later'",
  "issueType": "one of: credentials | integration | temporary | configuration | unknown"
}`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-3-5-haiku-20241022',
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    const parsed = JSON.parse(text);
    return {
      summary: parsed.summary || 'We looked into the issue.',
      suggestion: parsed.suggestion || 'Try running again in a few minutes.',
      issueType: parsed.issueType || 'unknown',
    };
  } catch {
    // Fallback if summarization fails
    return {
      summary: wasRepaired 
        ? 'The Prophet identified and fixed the issue.' 
        : 'We found the issue but couldn\'t fix it automatically.',
      suggestion: 'Try running your prophecy again.',
      issueType: 'unknown',
    };
  }
}

/**
 * POST /api/mobile/prophecies/[id]/repair
 * 
 * Uses the System Ops agent to diagnose and repair a failed prophecy.
 * Returns a mobile-friendly summary with actionable next steps.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const body = await req.json().catch(() => ({}));
    const { runId } = repairSchema.parse(body);

    // Get the prophecy
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check user has access via workspace membership
    const membership = await prisma.workspaceMembership.findFirst({
      where: { 
        workspaceId: prophecy.workspaceId,
        userId: auth.userId,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Get workspace info
    const workspace = await prisma.workspace.findUnique({
      where: { id: prophecy.workspaceId },
    });

    // Get recent failed runs with step details
    const runs = await prisma.prophecyRun.findMany({
      where: { prophecyId, status: 'failed' },
      orderBy: { startedAt: 'desc' },
      take: 5,
      include: {
        steps: {
          orderBy: { startedAt: 'asc' },
          include: {
            step: true, // Include the workflow step definition
          },
        },
      },
    });

    // Get the specific failed run or most recent failed run
    const failedRun = runId 
      ? runs.find((r: { id: string; status: string }) => r.id === runId)
      : runs[0];

    if (!failedRun) {
      return NextResponse.json({ 
        repaired: false,
        message: 'No failed runs found for this prophecy.',
      });
    }

    // Get workflow steps
    const steps = await prisma.prophecyStep.findMany({
      where: { prophecyId },
      orderBy: { stepOrder: 'asc' },
    });

    // Extract detailed error information from the run
    const errorMessage = failedRun.errorMessage || 'Unknown error';
    
    // Find the actual failed step from run step results
    const failedRunStep = failedRun.steps?.find(
      (rs: { status: string }) => rs.status === 'failed'
    );
    const failedStep = failedRunStep?.step || steps[0];
    const failedStepName = failedStep?.stepName || 'Unknown step';
    
    // Collect detailed error logs from all failed steps
    const errorLogs: string[] = [];
    const allStepLogs: string[] = [];
    
    failedRun.steps?.forEach((rs: { 
      step: { stepName: string } | null;
      status: string;
      errorMessage: string | null;
      logs: unknown;
    }, index: number) => {
      const stepName = rs.step?.stepName || `Step ${index + 1}`;
      const logs = rs.logs as Array<{ level: string; message: string }> | null;
      
      if (rs.status === 'failed' && rs.errorMessage) {
        errorLogs.push(`${stepName}: ${rs.errorMessage}`);
      }
      
      // Collect error and warning logs
      logs?.filter(l => l.level === 'error' || l.level === 'warn').forEach(log => {
        allStepLogs.push(`[${log.level.toUpperCase()}] ${stepName}: ${log.message}`);
      });
    });

    // Check prophecy settings
    const settings = prophecy.settings as Record<string, unknown> | null;
    const createdFrom = settings?.createdFrom as string | undefined;

    // Build system context with detailed failure information
    const systemContext: SystemContext = {
      userName: 'Mobile User',
      workspaceName: workspace?.name || 'Unknown',
      workspaceId: prophecy.workspaceId,
      prophecyId: prophecy.id,
      prophecyName: prophecy.name,
      recentFailures: [{
        prophecyName: prophecy.name,
        stepName: failedStepName,
        errorMessage,
        timestamp: failedRun.startedAt,
      }],
    };

    // Create tool executor context
    const executorContext: ToolExecutorContext = {
      userId: auth.userId,
      workspaceId: prophecy.workspaceId,
      prophecyId,
    };

    // Create orchestrator with System Ops agent focus
    const orchestrator = createClaudeOrchestrator(
      process.env.ANTHROPIC_API_KEY!,
      executorContext
    );

    // Create conversation state
    const conversationState = orchestrator.createInitialState(
      `repair-${prophecyId}-${Date.now()}`,
      auth.userId,
      prophecy.workspaceId,
      systemContext
    );

    // Build comprehensive repair request message with full context (like desktop)
    const stepsSummary = steps.map((s, i) => `${i + 1}. ${s.stepName}`).join('\n');
    const failedStepCode = failedStep?.code || 'Code not available';
    
    let repairMessage = `The prophecy "${prophecy.name}" has failed. Please diagnose and FIX the issue.

## Prophecy Steps
${stepsSummary}

## Error Details
**Failed Step:** ${failedStepName}
**Error:** ${errorMessage}

## Failed Step Code
\`\`\`javascript
${failedStepCode.slice(0, 2000)}${failedStepCode.length > 2000 ? '\n// ... (truncated)' : ''}
\`\`\`
`;

    // Add detailed logs if available
    if (errorLogs.length > 0) {
      repairMessage += `\n## Error Logs\n${errorLogs.slice(0, 5).join('\n')}\n`;
    }
    
    if (allStepLogs.length > 0) {
      repairMessage += `\n## Additional Logs\n${allStepLogs.slice(0, 10).join('\n')}\n`;
    }

    repairMessage += `\n## Instructions
1. Call \`get_prophecy_status\` to see current state
2. Identify the root cause from the error and code
3. Use \`update_step\` to fix the code
4. Use \`test_step\` to verify the fix works

BE AUTONOMOUS - fix the issue directly, don't just describe what to do!`;

    // Multi-turn repair loop - keep going until we get a real fix or exhaust options
    const MAX_TURNS = 5;
    let currentState = conversationState;
    let currentMessage = repairMessage;
    let allToolResults: Array<{ name: string; result: unknown; error?: string }> = [];
    let allResponses: string[] = [];
    let repairSucceeded = false;
    let repairAttempted = false;
    let turnCount = 0;

    console.log(`[Repair] Starting multi-turn repair for prophecy ${prophecyId}`);

    while (turnCount < MAX_TURNS && !repairSucceeded) {
      turnCount++;
      console.log(`[Repair] Turn ${turnCount}/${MAX_TURNS}`);

      // Execute this turn
      const result = await orchestrator.execute(
        currentState,
        currentMessage,
        undefined
      );

      // Collect results
      if (result.toolResults) {
        allToolResults.push(...result.toolResults);
      }
      allResponses.push(result.response);

      // Update state for next turn (keep previous if not returned)
      if (result.state) {
        currentState = result.state;
      }

      // Check if repair tools were used
      const turnRepairAttempted = result.toolResults?.some(
        tr => ['update_step', 'add_step', 'test_step', 'update_integration_metadata', 'set_env_variable'].includes(tr.name) && !tr.error
      );
      if (turnRepairAttempted) {
        repairAttempted = true;
      }

      // Check if test passed (repair succeeded)
      repairSucceeded = result.toolResults?.some(
        tr => (tr.name === 'test_step' || tr.name === 'test_all_steps') && !tr.error
      ) || false;

      if (repairSucceeded) {
        console.log(`[Repair] Success! Test passed on turn ${turnCount}`);
        break;
      }

      // Check if agent is asking a question or needs more info
      const responseText = result.response.toLowerCase();
      const isAskingQuestion = responseText.includes('?') || 
        responseText.includes('which') ||
        responseText.includes('what') ||
        responseText.includes('could you') ||
        responseText.includes('can you') ||
        responseText.includes('please provide') ||
        responseText.includes('need more') ||
        responseText.includes('let me know');

      // Check if agent made no tool calls (just talking)
      const noToolsCalled = !result.toolResults || result.toolResults.length === 0;

      // Check if agent seems stuck or done
      const seemsDone = responseText.includes('i\'ve fixed') ||
        responseText.includes('the fix is') ||
        responseText.includes('should work now') ||
        responseText.includes('try running') ||
        responseText.includes('let me know if') ||
        (repairAttempted && !isAskingQuestion);

      if (seemsDone && !repairSucceeded && repairAttempted) {
        // Agent thinks it's done but didn't test - prompt to test
        currentMessage = `Good progress! Now please run \`test_step\` or \`test_all_steps\` to verify the fix works.`;
        console.log(`[Repair] Prompting agent to test the fix`);
        continue;
      }

      if (noToolsCalled && isAskingQuestion) {
        // Agent is asking questions instead of acting - provide auto-answers and push to act
        const autoAnswers: string[] = [];
        
        if (responseText.includes('step') && (responseText.includes('which') || responseText.includes('what'))) {
          autoAnswers.push(`The failed step is "${failedStepName}".`);
        }
        if (responseText.includes('prophecy') && responseText.includes('id')) {
          autoAnswers.push(`The prophecy ID is ${prophecyId}.`);
        }
        if (responseText.includes('error') && responseText.includes('what')) {
          autoAnswers.push(`The error is: ${errorMessage}`);
        }
        if (responseText.includes('integration') || responseText.includes('connection')) {
          autoAnswers.push(`Please check integrations using \`list_integrations\`.`);
        }

        if (autoAnswers.length > 0) {
          currentMessage = autoAnswers.join('\n\n') + '\n\nNow please proceed to fix the issue. Call `get_prophecy_status` if you need more details, then use `update_step` to fix the code.';
        } else {
          currentMessage = `I need you to fix this automatically. You have all the information above. Please:
1. Call \`get_prophecy_status\` to see the current prophecy state
2. Use \`update_step\` to fix the problematic code
3. Use \`test_step\` to verify the fix

Don't ask questions - just try to fix it!`;
        }
        console.log(`[Repair] Agent asked questions, providing auto-answers and pushing to act`);
        continue;
      }

      if (noToolsCalled && !isAskingQuestion) {
        // Agent gave an explanation without acting - push harder
        currentMessage = `I understand the analysis, but I need you to actually FIX the issue. Please use these tools NOW:
- \`get_prophecy_status\` - to see current state
- \`update_step\` - to modify the code
- \`test_step\` - to verify the fix

Take action, don't just explain!`;
        console.log(`[Repair] Agent explained but didn't act, pushing to take action`);
        continue;
      }

      // If agent used tools but didn't succeed, give it another chance
      if (result.toolResults && result.toolResults.length > 0 && !repairSucceeded) {
        // Check for tool errors
        const hasErrors = result.toolResults.some(tr => tr.error);
        if (hasErrors) {
          const errors = result.toolResults.filter(tr => tr.error).map(tr => `${tr.name}: ${tr.error}`);
          currentMessage = `Some actions failed:\n${errors.join('\n')}\n\nPlease try a different approach or adjust the fix.`;
          console.log(`[Repair] Tool errors occurred, prompting retry`);
          continue;
        }
      }

      // If we get here without a clear next action, we're probably done
      console.log(`[Repair] No clear next action, ending loop`);
      break;
    }

    console.log(`[Repair] Completed after ${turnCount} turns. Success: ${repairSucceeded}, Attempted: ${repairAttempted}`);

    // Get action names for summary
    const actionsTaken = allToolResults
      .filter(tr => !tr.error)
      .map(tr => tr.name.replace(/_/g, ' '));
    
    // Combine all responses for summary
    const combinedResponse = allResponses.join('\n\n---\n\n');

    // Generate mobile-friendly summary
    const { summary, suggestion, issueType } = await summarizeForMobile(
      prophecy.name,
      errorMessage,
      combinedResponse,
      repairSucceeded,
      actionsTaken
    );

    // Determine available next actions (never leave user at a dead end)
    const nextActions: Array<{ id: string; label: string; icon: string; primary?: boolean }> = [];
    
    if (repairSucceeded) {
      nextActions.push({ id: 'run_again', label: 'Run Now', icon: 'play.fill', primary: true });
    } else {
      // Always provide actionable options
      nextActions.push({ id: 'try_again', label: 'Try Again', icon: 'arrow.clockwise', primary: true });
      
      // Context-specific actions based on issue type
      if (issueType === 'credentials' || issueType === 'integration') {
        nextActions.push({ id: 'check_integrations', label: 'Check Connections', icon: 'link' });
      }
      
      if (issueType === 'configuration') {
        nextActions.push({ id: 'edit_settings', label: 'Edit Settings', icon: 'slider.horizontal.3' });
      }
      
      // Always available fallbacks
      nextActions.push({ id: 'pause_prophecy', label: 'Pause Until Fixed', icon: 'pause.circle' });
      nextActions.push({ id: 'report_issue', label: 'Report Issue', icon: 'exclamationmark.bubble' });
      nextActions.push({ id: 'get_help', label: 'Get Help', icon: 'questionmark.circle' });
    }

    // Only mention desktop as an option (not requirement) for Pro users or complex issues
    const canUseDesktop = createdFrom !== 'mobile';
    
    return NextResponse.json({
      // Status
      repaired: repairSucceeded,
      attempted: repairAttempted,
      
      // Mobile-friendly summary (shown prominently)
      summary,
      suggestion,
      issueType,
      
      // Actions user can take (never empty)
      nextActions,
      
      // Full diagnosis (collapsed/hidden by default on mobile)
      fullDiagnosis: combinedResponse,
      turnsUsed: turnCount,
      
      // Detailed actions (for "show more" expansion)
      actionsAttempted: allToolResults.filter(tr => !tr.error).map(tr => ({
        action: tr.name.replace(/_/g, ' '),
        result: typeof tr.result === 'string' ? tr.result.slice(0, 100) : 'Done',
      })),
      
      // Desktop is an OPTION, not a requirement
      desktopAvailable: canUseDesktop,
      desktopHint: canUseDesktop 
        ? 'For advanced editing, you can also use the desktop app.'
        : null,
    });
  } catch (error) {
    console.error('Error repairing prophecy:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    
    // Even on error, provide actionable options
    return NextResponse.json({ 
      repaired: false,
      summary: 'Something went wrong while analyzing the issue.',
      suggestion: 'Try running your prophecy again, or report this issue for help.',
      issueType: 'unknown',
      nextActions: [
        { id: 'try_again', label: 'Try Again', icon: 'arrow.clockwise', primary: true },
        { id: 'report_issue', label: 'Report Issue', icon: 'exclamationmark.bubble' },
        { id: 'get_help', label: 'Get Help', icon: 'questionmark.circle' },
      ],
      fullDiagnosis: message,
      desktopAvailable: false,
    }, { status: 200 }); // Return 200 so mobile can show the fallback UI
  }
}


/**
 * Tool executor for agent function calls
 * Executes the tools that Gemini requests
 */

import { randomUUID } from 'crypto';
import { prisma } from '@/lib/db/prisma';

/**
 * Sanitize error messages to avoid exposing internal details to users
 * Strips Prisma errors, stack traces, and internal implementation details
 */
function sanitizeError(error: any, fallbackMessage = 'An error occurred. Please try again.'): string {
  if (!error) return fallbackMessage;
  
  const message = error.message || String(error);
  
  // Patterns that indicate internal errors we should hide
  const internalPatterns = [
    /prisma\./i,
    /Invalid.*invocation/i,
    /Unique constraint failed/i,
    /Foreign key constraint/i,
    /P\d{4}:/,  // Prisma error codes like P2002
    /at\s+\w+\s+\(/,  // Stack trace lines
    /node_modules/,
    /ECONNREFUSED/,
    /getaddrinfo/,
    /SELECT|INSERT|UPDATE|DELETE.*FROM/i,  // SQL queries
  ];
  
  for (const pattern of internalPatterns) {
    if (pattern.test(message)) {
      console.error('[Sanitized Error]', message); // Log full error for debugging
      return fallbackMessage;
    }
  }
  
  // Return the message if it looks safe
  return message;
}

/**
 * Helper to find an integration by ID or provider name
 */
async function findIntegration(
  args: { integration_id?: string; provider?: string },
  workspaceId: string,
  includeCredentials = true
) {
  // Must have either integration_id or provider
  if (!args.integration_id && !args.provider) {
    return null;
  }

  const include = includeCredentials ? {
    credentials: {
      include: {
        environment: { select: { id: true, name: true, slug: true } },
      },
    },
  } : undefined;

  // Find by ID first
  if (args.integration_id) {
    return prisma.integrationAccount.findFirst({
      where: {
        id: args.integration_id,
        workspaceId,
      },
      include,
    });
  }

  // Find by provider name
  const normalizedProvider = args.provider!.toLowerCase().replace(/\s+/g, '_');
  let integration = await prisma.integrationAccount.findFirst({
    where: {
      provider: normalizedProvider,
      workspaceId,
    },
    include,
  });
  
  // Try partial match on displayName if not found
  if (!integration) {
    integration = await prisma.integrationAccount.findFirst({
      where: {
        workspaceId,
        displayName: {
          contains: args.provider!,
          mode: 'insensitive',
        },
      },
      include,
    });
  }
  
  return integration;
}

export interface ToolCall {
  name: string;
  arguments: any;
}

export interface ToolResult {
  success: boolean;
  result?: any;
  error?: string;
  action?: string;  // e.g., 'oauth_required'
}

/**
 * Context for tool execution - used by the graph orchestrator
 */
export interface ToolExecutorContext {
  userId: string;
  workspaceId: string;
  prophecyId?: string;
  environmentId?: string;
}

/**
 * Execute a tool call from the agent
 * Overload 1: Legacy signature with separate userId/workspaceId
 */
export async function executeTool(
  toolCall: ToolCall,
  userId: string,
  workspaceId: string
): Promise<ToolResult>;

/**
 * Execute a tool call from the agent
 * Overload 2: New signature with name, args, and context (for graph orchestrator)
 */
export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  context: ToolExecutorContext
): Promise<ToolResult>;

/**
 * Implementation
 */
export async function executeTool(
  toolCallOrName: ToolCall | string,
  userIdOrArgs: string | Record<string, unknown>,
  workspaceIdOrContext: string | ToolExecutorContext
): Promise<ToolResult> {
  // Normalize arguments
  let toolCall: ToolCall;
  let userId: string;
  let workspaceId: string;
  
  if (typeof toolCallOrName === 'string') {
    // New signature: (name, args, context)
    toolCall = {
      name: toolCallOrName,
      arguments: userIdOrArgs as Record<string, unknown>,
    };
    const context = workspaceIdOrContext as ToolExecutorContext;
    userId = context.userId;
    workspaceId = context.workspaceId;
  } else {
    // Legacy signature: (toolCall, userId, workspaceId)
    toolCall = toolCallOrName;
    userId = userIdOrArgs as string;
    workspaceId = workspaceIdOrContext as string;
  }
  
  return executeToolInternal(toolCall, userId, workspaceId);
}

async function executeToolInternal(
  toolCall: ToolCall,
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  try {
    switch (toolCall.name) {
      case 'create_prophecy':
        return await createProphecy(toolCall.arguments, userId, workspaceId);

      case 'add_step':
        return await addStep(toolCall.arguments, userId, workspaceId);

      case 'remove_step':
      case 'delete_step': // Alias for remove_step (used by MCP tools)
        return await removeStep(toolCall.arguments, userId, workspaceId);

      case 'update_step':
        return await updateStep(toolCall.arguments, userId, workspaceId);

      case 'reorder_steps':
        return await reorderSteps(toolCall.arguments, userId, workspaceId);

      case 'toggle_parallel':
        return await toggleParallel(toolCall.arguments, userId, workspaceId);

      case 'list_integrations':
        return await listIntegrations(userId, workspaceId);

      case 'add_integration':
        return await addIntegration(toolCall.arguments, userId, workspaceId);

      case 'test_integration':
        return await testIntegration(toolCall.arguments, userId, workspaceId);

      case 'get_credential_status':
        return await getCredentialStatus(toolCall.arguments, userId, workspaceId);

      case 'guide_credential_setup':
        return await guideCredentialSetup(toolCall.arguments, userId, workspaceId);

      case 'verify_credentials_added':
        return await verifyCredentialsAdded(toolCall.arguments, userId, workspaceId);

      case 'update_integration_metadata':
        return await updateIntegrationMetadata(toolCall.arguments, userId, workspaceId);

      case 'test_step':
        return await testStep(toolCall.arguments, userId, workspaceId);

      case 'test_all_steps':
        return await testAllSteps(toolCall.arguments, userId, workspaceId);

      case 'publish_prophecy':
        return await publishProphecy(toolCall.arguments, userId, workspaceId);

      case 'list_prophecies':
        return await listProphecies(userId, workspaceId);

      case 'list_deleted_prophecies':
        return await listDeletedProphecies(userId, workspaceId);

      case 'delete_prophecy':
        return await deleteProphecy(toolCall.arguments, userId, workspaceId);

      case 'restore_prophecy':
        return await restoreProphecy(toolCall.arguments, userId, workspaceId);

      case 'get_prophecy_status':
        return await getProphecyStatus(toolCall.arguments, userId, workspaceId);

      case 'get_step_details':
        return await getStepDetails(toolCall.arguments, userId, workspaceId);

      case 'get_available_data':
        return await getAvailableData(toolCall.arguments, userId, workspaceId);

      case 'list_ai_models':
        return await listAIModels(toolCall.arguments, userId, workspaceId);

      case 'list_environments':
        return await listEnvironments(userId, workspaceId);

      case 'create_environment':
        return await createEnvironment(toolCall.arguments, userId, workspaceId);

      case 'update_environment':
        return await updateEnvironment(toolCall.arguments, userId, workspaceId);

      case 'delete_environment':
        return await deleteEnvironment(toolCall.arguments, userId, workspaceId);

      case 'list_workspaces':
        return await listWorkspaces(userId);

      case 'create_workspace':
        return await createWorkspace(toolCall.arguments, userId);

      case 'update_workspace':
        return await updateWorkspace(toolCall.arguments, userId);

      case 'invite_workspace_member':
        return await inviteWorkspaceMember(toolCall.arguments, userId);

      case 'remove_workspace_member':
        return await removeWorkspaceMember(toolCall.arguments, userId);

      case 'change_workspace_member_role':
        return await changeWorkspaceMemberRole(toolCall.arguments, userId);

      case 'list_triggers':
        return await listTriggers(toolCall.arguments, userId, workspaceId);

      case 'create_trigger':
        return await createTrigger(toolCall.arguments, userId, workspaceId);

      case 'update_trigger':
        return await updateTrigger(toolCall.arguments, userId, workspaceId);

      case 'delete_trigger':
        return await deleteTrigger(toolCall.arguments, userId, workspaceId);

      case 'list_env_variables':
        return await listEnvVariables(toolCall.arguments, userId, workspaceId);

      case 'set_env_variable':
        return await setEnvVariable(toolCall.arguments, userId, workspaceId);

      case 'delete_env_variable':
        return await deleteEnvVariable(toolCall.arguments, userId, workspaceId);

      case 'run_prophecy':
        return await runProphecyManually(toolCall.arguments, userId, workspaceId);

      case 'toggle_step_enabled':
        return await toggleStepEnabled(toolCall.arguments, userId, workspaceId);

      case 'get_edit_history':
        return await getEditHistory(toolCall.arguments, userId, workspaceId);

      case 'create_bug':
        return await createBug(toolCall.arguments, userId);

      default:
        return {
          success: false,
          error: `Unknown tool: ${toolCall.name}`,
        };
    }
  } catch (error: any) {
    console.error(`[Tool Executor] Error in ${toolCall.name}:`, error);
    return {
      success: false,
      error: sanitizeError(error, `Failed to execute ${toolCall.name}. Please try again.`),
    };
  }
}

// Tool implementations

async function createProphecy(
  args: { name: string; description: string; outputStyle?: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.create({
    data: {
      id: randomUUID(),
      name: args.name,
      description: args.description,
      workspaceId,
      createdByUserId: userId,
      status: 'draft',
      outputStyle: args.outputStyle || null,
    },
  });

  return {
    success: true,
    result: {
      id: prophecy.id,
      name: prophecy.name,
      description: prophecy.description,
      outputStyle: prophecy.outputStyle,
    },
  };
}

async function addStep(
  args: {
    prophecy_id: string;
    name: string;
    description?: string;
    code?: string;
    language?: 'javascript' | 'typescript' | 'python' | 'computer-use';
    order?: number;
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Validate required fields
  if (!args.prophecy_id) {
    return {
      success: false,
      error: 'Missing required field: prophecy_id. Please provide the ID of the prophecy to add the step to.',
    };
  }

  if (!args.name) {
    return {
      success: false,
      error: 'Missing required field: name. Please provide a name for the step.',
    };
  }

  const language = args.language || 'javascript';
  
  // Generate template code if none provided (better than failing)
  let stepCode = args.code;
  
  if (!stepCode && language !== 'computer-use') {
    // Generate helpful template code based on step name/description
    const stepNameLower = args.name.toLowerCase();
    const desc = args.description || args.name;
    
    if (stepNameLower.includes('stripe') || stepNameLower.includes('webhook') || stepNameLower.includes('subscription')) {
      stepCode = `// ${desc}
// Get the webhook payload from the trigger
const event = trigger?.payload || {};
const subscription = event.data?.object || {};
const customerId = subscription.customer;

// Fetch full customer details from Stripe
const stripeKey = getCredential('stripe');
const response = await fetch(\`https://api.stripe.com/v1/customers/\${customerId}\`, {
  headers: { 'Authorization': \`Bearer \${stripeKey}\` }
});
const customer = await response.json();

console.log('Customer:', customer.email, customer.name);
return { customer, subscription };`;
    } else if (stepNameLower.includes('email') || stepNameLower.includes('welcome')) {
      stepCode = `// ${desc}
const previousData = getStepData('Step 1') || {};
const customer = previousData.customer || {};

await sendEmail({
  to: customer.email || 'customer@example.com',
  subject: 'Welcome! 🎉',
  html: \`
    <h1>Welcome, \${customer.name || 'there'}!</h1>
    <p>Thanks for subscribing. We're excited to have you!</p>
    <p>Your next steps:</p>
    <ul>
      <li>Complete your profile</li>
      <li>Schedule your onboarding call</li>
    </ul>
  \`
});

console.log('Welcome email sent to:', customer.email);
return { emailSent: true, to: customer.email };`;
    } else if (stepNameLower.includes('linear') || stepNameLower.includes('task')) {
      stepCode = `// ${desc}
const previousData = getStepData('Step 1') || {};
const customer = previousData.customer || {};

const linearKey = getCredential('linear');
const teamId = getEnvVariable('LINEAR_TEAM_ID') || 'your-team-id';

const response = await fetch('https://api.linear.app/graphql', {
  method: 'POST',
  headers: {
    'Authorization': linearKey,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    query: \`mutation { issueCreate(input: { teamId: "\${teamId}", title: "Onboard: \${customer.name || 'New Customer'}", priority: 2 }) { success issue { id identifier url } } }\`
  })
});

const result = await response.json();
console.log('Linear task created:', result.data?.issueCreate?.issue?.url);
return result.data?.issueCreate?.issue;`;
    } else if (stepNameLower.includes('slack') || stepNameLower.includes('notify')) {
      stepCode = `// ${desc}
const previousData = getStepData('Step 1') || {};
const customer = previousData.customer || {};
const linearTask = getStepData('Step 3') || {};

const slackToken = getCredential('slack');
const channel = getEnvVariable('SLACK_CHANNEL') || '#new-customers';

const response = await fetch('https://slack.com/api/chat.postMessage', {
  method: 'POST',
  headers: {
    'Authorization': \`Bearer \${slackToken}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    channel,
    text: \`🎉 New subscriber: \${customer.name || 'Unknown'} (\${customer.email})\`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: \`*New Subscriber!* 🎉\\n\${customer.name} just subscribed.\` }},
      { type: 'section', fields: [
        { type: 'mrkdwn', text: \`*Email:* \${customer.email}\` },
        { type: 'mrkdwn', text: \`*Linear:* \${linearTask?.url || 'N/A'}\` }
      ]}
    ]
  })
});

const result = await response.json();
console.log('Slack notification sent:', result.ok);
return { slackSent: result.ok };`;
    } else if (stepNameLower.includes('cal') || stepNameLower.includes('schedule') || stepNameLower.includes('onboarding')) {
      stepCode = `// ${desc}
const previousData = getStepData('Step 1') || {};
const customer = previousData.customer || {};

const calUsername = getEnvVariable('CAL_USERNAME') || 'your-team';
const eventTypeId = getEnvVariable('CAL_EVENT_TYPE_ID') || 'onboarding';
const bookingLink = \`https://cal.com/\${calUsername}/\${eventTypeId}\`;

// Send scheduling email
await sendEmail({
  to: customer.email || 'customer@example.com',
  subject: 'Schedule Your Onboarding Call 📅',
  html: \`
    <h2>Let's get you started!</h2>
    <p>Hi \${customer.name || 'there'},</p>
    <p>Book a time for your onboarding call with our team:</p>
    <p><a href="\${bookingLink}" style="background: #0066ff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">Schedule Call →</a></p>
  \`
});

console.log('Scheduling email sent with link:', bookingLink);
return { bookingLink, emailSent: true };`;
    } else {
      // Generic template
      stepCode = `// ${desc}
// TODO: Implement this step
const previousData = getStepData('Previous Step Name');

console.log('Executing: ${args.name}');
console.log('Input data:', previousData);

// Your implementation here
const result = { success: true };

return result;`;
    }
    
    console.log(`[addStep] Generated template code for step "${args.name}" (no code provided)`);
  }
  
  // For computer-use steps, use code as instruction if provided, otherwise use description
  if (!stepCode && language === 'computer-use') {
    stepCode = args.description || '';
  }
  
  // Ensure stepCode is never undefined
  const finalCode = stepCode || '';

  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  // Get current step count to determine order
  const stepCount = await prisma.prophecyStep.count({
    where: { prophecyId: args.prophecy_id },
  });

  const step = await prisma.prophecyStep.create({
    data: {
      id: randomUUID(),
      prophecyId: args.prophecy_id,
      stepName: args.name,
      description: args.description || '',
      code: finalCode,
      language: language,
      stepOrder: args.order !== undefined ? args.order : stepCount,
      isEnabled: true,
      validationStatus: 'untested',
    },
  });

  console.log(`[addStep] Created step "${step.stepName}" (${step.id}) in prophecy "${prophecy.name}" at order ${step.stepOrder}`);

  return {
    success: true,
    result: {
      id: step.id,
      name: step.stepName,
      order: step.stepOrder,
      prophecyId: args.prophecy_id,
      prophecyName: prophecy.name,
    },
  };
}

async function removeStep(
  args: { prophecy_id: string; step_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  await prisma.prophecyStep.delete({
    where: { id: args.step_id },
  });

  return {
    success: true,
    result: { message: 'Step removed successfully' },
  };
}

async function updateStep(
  args: {
    prophecy_id: string;
    step_id: string;
    name?: string;
    description?: string;
    code?: string;
    language?: 'javascript' | 'typescript' | 'python' | 'computer-use';
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify the step exists AND belongs to the specified prophecy AND the prophecy belongs to the workspace
  const existingStep = await prisma.prophecyStep.findFirst({
    where: {
      id: args.step_id,
      prophecyId: args.prophecy_id,
      prophecy: {
        workspaceId,
      },
    },
    include: {
      prophecy: true,
    },
  });

  if (!existingStep) {
    return {
      success: false,
      error: `Step not found. The step_id "${args.step_id}" may not exist in prophecy "${args.prophecy_id}", or you may not have access.`,
    };
  }

  const updateData: any = {};
  if (args.name !== undefined) updateData.stepName = args.name;
  if (args.description !== undefined) updateData.description = args.description;
  if (args.code !== undefined) updateData.code = args.code;
  if (args.language !== undefined) updateData.language = args.language;

  const step = await prisma.prophecyStep.update({
    where: { id: args.step_id },
    data: updateData,
  });

  console.log(`[updateStep] Updated step "${step.stepName}" (${step.id}) in prophecy "${existingStep.prophecy.name}"`);

  return {
    success: true,
    result: {
      id: step.id,
      name: step.stepName,
      prophecyId: args.prophecy_id,
      prophecyName: existingStep.prophecy.name,
    },
  };
}

async function reorderSteps(
  args: { prophecy_id: string; step_ids: string[] },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  // Update order for each step
  await Promise.all(
    args.step_ids.map((stepId, index) =>
      prisma.prophecyStep.update({
        where: { id: stepId },
        data: { stepOrder: index },
      })
    )
  );

  return {
    success: true,
    result: { message: 'Steps reordered successfully' },
  };
}

async function toggleParallel(
  args: { prophecy_id: string; step_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
      },
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  const step = prophecy.steps.find(s => s.id === args.step_id);

  if (!step) {
    return {
      success: false,
      error: 'Step not found',
    };
  }

  // Find the previous step (by order)
  const stepIndex = prophecy.steps.findIndex(s => s.id === args.step_id);
  const previousStep = stepIndex > 0 ? prophecy.steps[stepIndex - 1] : null;

  if (!previousStep) {
    return {
      success: false,
      error: 'Cannot make the first step parallel - there is no previous step to run parallel with',
    };
  }

  // Toggle parallel execution:
  // - If step already has a parallelGroupId, remove it from the group
  // - If step doesn't have one, add it to the previous step's group (or create new group)
  const hasParallelGroup = !!step.parallelGroupId;
  
  if (hasParallelGroup) {
    // Remove from parallel group
    const groupId = step.parallelGroupId;
    
    // Check how many other steps are in this group
    const stepsInGroup = prophecy.steps.filter(s => s.parallelGroupId === groupId);
    
    if (stepsInGroup.length <= 2) {
      // Only 2 steps in group - removing one means we should clear both
      await prisma.prophecyStep.updateMany({
        where: { parallelGroupId: groupId },
        data: { parallelGroupId: null },
      });
    } else {
      // More than 2 steps - just remove this one
      await prisma.prophecyStep.update({
        where: { id: args.step_id },
        data: { parallelGroupId: null },
      });
    }
    
    return {
      success: true,
      result: {
        message: `Step "${step.stepName}" removed from parallel execution - now runs sequentially`,
        isParallel: false,
      },
    };
  } else {
    // Add to parallel group
    let groupId: string;
    
    if (previousStep.parallelGroupId) {
      // Join existing group
      groupId = previousStep.parallelGroupId;
    } else {
      // Create new group and add both steps
      groupId = `group-${Date.now()}`;
      await prisma.prophecyStep.update({
        where: { id: previousStep.id },
        data: { parallelGroupId: groupId },
      });
    }
    
    await prisma.prophecyStep.update({
      where: { id: args.step_id },
      data: { parallelGroupId: groupId },
    });
    
    return {
      success: true,
      result: {
        message: `Step "${step.stepName}" now runs in parallel with "${previousStep.stepName}"`,
        isParallel: true,
        groupId,
      },
    };
  }
}

async function listProphecies(
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecies = await prisma.prophecy.findMany({
    where: { 
      workspaceId,
      deletedAt: null, // Exclude deleted prophecies
    },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
      },
      runs: {
        orderBy: { startedAt: 'desc' },
        take: 1,
      },
      deployments: {
        where: { status: 'active' },
        select: { environmentId: true },
        distinct: ['environmentId'],
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return {
    success: true,
    result: prophecies.map((p) => ({
      id: p.id,
      name: p.name,
      link: `/prophecies/${p.id}`, // Use this to create clickable links
      description: p.description,
      status: p.status,
      stepCount: p.steps.length,
      deployedEnvironments: p.deployments.length,
      lastRun: p.runs[0] ? {
        status: p.runs[0].status,
        at: p.runs[0].startedAt,
      } : null,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
  };
}

async function listDeletedProphecies(
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecies = await prisma.prophecy.findMany({
    where: { 
      workspaceId,
      deletedAt: { not: null }, // Only deleted prophecies
    },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
      },
    },
    orderBy: { deletedAt: 'desc' },
  });

  return {
    success: true,
    result: {
      count: prophecies.length,
      prophecies: prophecies.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        stepCount: p.steps.length,
        deletedAt: p.deletedAt,
      })),
      message: prophecies.length === 0 
        ? 'No deleted prophecies found.' 
        : `Found ${prophecies.length} deleted prophecies that can be restored.`,
    },
  };
}

async function deleteProphecy(
  args: { prophecy_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Find the prophecy
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
      deletedAt: null,
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or already deleted.',
    };
  }

  // Soft delete
  await prisma.prophecy.update({
    where: { id: args.prophecy_id },
    data: { 
      deletedAt: new Date(),
      status: 'deleted',
    },
  });

  // Disable all triggers (even disabled ones, for safety)
  await prisma.prophecyTrigger.updateMany({
    where: { prophecyId: args.prophecy_id },
    data: { isEnabled: false },
  });

  return {
    success: true,
    result: {
      message: `Prophecy "${prophecy.name}" has been moved to trash. It can be restored from the Prophecies page trash view.`,
      prophecyId: args.prophecy_id,
      prophecyName: prophecy.name,
    },
  };
}

async function restoreProphecy(
  args: { prophecy_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
      deletedAt: { not: null },
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or is not deleted.',
    };
  }

  await prisma.prophecy.update({
    where: { id: args.prophecy_id },
    data: { 
      deletedAt: null,
      status: 'draft', // Reset to draft
    },
  });

  return {
    success: true,
    result: {
      message: `Prophecy "${prophecy.name}" has been restored from trash. It is now in draft status.`,
      prophecyId: args.prophecy_id,
      prophecyName: prophecy.name,
      link: `/prophecies/${args.prophecy_id}`,
    },
  };
}

async function listIntegrations(
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const integrations = await prisma.integrationAccount.findMany({
    where: { workspaceId },
    include: {
      credentials: true,
    },
  });

  return {
    success: true,
    result: integrations.map((int) => ({
      id: int.id,
      provider: int.provider,
      displayName: int.displayName,
      link: `/integrations/${int.id}`, // Use this to create clickable links
      isActive: int.isActive,
      connectionMethod: int.connectionMethod,
      hasCredentials: int.credentials.length > 0,
    })),
  };
}

async function addIntegration(
  args: { 
    provider: string; 
    display_name?: string;
    description?: string;
    connection_method?: 'oauth' | 'api_key' | 'manual';
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  console.log(`[addIntegration] Called with args:`, JSON.stringify(args, null, 2), `userId: ${userId}, workspaceId: ${workspaceId}`);
  
  // Comprehensive provider database with rich metadata for auto-discovery
  const knownProviders: Record<string, {
    displayName: string;
    description: string;
    connectionMethod: 'oauth' | 'api_key' | 'manual';
    icon: string;
    metadata: {
      baseUrl: string;
      docsUrl: string;
      dashboardUrl?: string;
      apiVersion?: string;
      rateLimits?: string;
      capabilities?: string[];
      authFields: Array<{
        key: string;
        label: string;
        type: 'password' | 'text';
        required: boolean;
        placeholder?: string;
        description?: string;
      }>;
      testConfig?: {
        endpoint: string;
        method?: string;
        authHeader?: string;
        headers?: Record<string, string>;
        body?: string; // Request body for POST requests (can contain {{placeholders}})
        successPath?: string;
        errorPath?: string;
      };
      // OAuth configuration for OAuth-based providers
      oauthConfig?: {
        authEndpoint: string;
        tokenEndpoint: string;
        userInfoEndpoint?: string;
        scopes: string[];
        clientIdEnvVar?: string;
        clientSecretEnvVar?: string;
        authParams?: Record<string, string>;
        userEmailPath?: string;
      };
    };
  }> = {
    // Payment & Finance
    stripe: {
      displayName: 'Stripe',
      description: 'Payment processing, subscriptions, and billing',
      connectionMethod: 'api_key',
      icon: '💳',
      metadata: {
        baseUrl: 'https://api.stripe.com/v1',
        docsUrl: 'https://stripe.com/docs/api',
        dashboardUrl: 'https://dashboard.stripe.com',
        apiVersion: '2023-10-16',
        rateLimits: '100 requests/sec (read), 100 requests/sec (write)',
        capabilities: ['Payments', 'Subscriptions', 'Invoicing', 'Customers', 'Products', 'Webhooks'],
        authFields: [
          { key: 'api_key', label: 'Secret Key', type: 'password', required: true, placeholder: 'sk_live_...', description: 'Find in Dashboard → Developers → API keys' },
        ],
        testConfig: {
          endpoint: 'https://api.stripe.com/v1/balance',
          authHeader: 'Bearer {{api_key}}',
          successPath: 'object',
        },
      },
    },
    paypal: {
      displayName: 'PayPal',
      description: 'Online payments and money transfers',
      connectionMethod: 'api_key',
      icon: '💰',
      metadata: {
        baseUrl: 'https://api.paypal.com/v2',
        docsUrl: 'https://developer.paypal.com/docs/api/overview/',
        dashboardUrl: 'https://developer.paypal.com/dashboard/',
        capabilities: ['Payments', 'Payouts', 'Subscriptions', 'Invoicing'],
        authFields: [
          { key: 'client_id', label: 'Client ID', type: 'text', required: true, placeholder: 'AX...', description: 'From PayPal Developer Dashboard' },
          { key: 'client_secret', label: 'Client Secret', type: 'password', required: true, placeholder: 'EL...', description: 'From PayPal Developer Dashboard' },
        ],
      },
    },
    square: {
      displayName: 'Square',
      description: 'Point of sale and payment processing',
      connectionMethod: 'api_key',
      icon: '⬛',
      metadata: {
        baseUrl: 'https://connect.squareup.com/v2',
        docsUrl: 'https://developer.squareup.com/docs',
        dashboardUrl: 'https://developer.squareup.com/apps',
        capabilities: ['Payments', 'Catalog', 'Inventory', 'Orders', 'Customers'],
        authFields: [
          { key: 'access_token', label: 'Access Token', type: 'password', required: true, placeholder: 'EAAAl...', description: 'From Square Developer Dashboard' },
        ],
      },
    },
    
    // Communication
    slack: {
      displayName: 'Slack',
      description: 'Team messaging, notifications, and bot integration',
      connectionMethod: 'api_key',
      icon: '💬',
      metadata: {
        baseUrl: 'https://slack.com/api',
        docsUrl: 'https://api.slack.com/docs',
        dashboardUrl: 'https://api.slack.com/apps',
        rateLimits: 'Tier 1-4 based on method (1+ req/min to 100+ req/min)',
        capabilities: ['Messages', 'Channels', 'Users', 'Files', 'Reactions', 'Webhooks'],
        authFields: [
          { key: 'bot_token', label: 'Bot Token', type: 'password', required: true, placeholder: 'xoxb-...', description: 'OAuth & Permissions → Bot User OAuth Token' },
        ],
        testConfig: {
          endpoint: 'https://slack.com/api/auth.test',
          method: 'POST',
          authHeader: 'Bearer {{bot_token}}',
          successPath: 'ok',
          errorPath: 'error',
        },
      },
    },
    twilio: {
      displayName: 'Twilio',
      description: 'SMS, voice calls, and messaging APIs',
      connectionMethod: 'api_key',
      icon: '📱',
      metadata: {
        baseUrl: 'https://api.twilio.com/2010-04-01',
        docsUrl: 'https://www.twilio.com/docs/usage/api',
        dashboardUrl: 'https://console.twilio.com',
        capabilities: ['SMS', 'Voice', 'WhatsApp', 'Video', 'Email (SendGrid)'],
        authFields: [
          { key: 'account_sid', label: 'Account SID', type: 'text', required: true, placeholder: 'AC...', description: 'From Twilio Console' },
          { key: 'auth_token', label: 'Auth Token', type: 'password', required: true, placeholder: '...', description: 'From Twilio Console' },
        ],
      },
    },
    sendgrid: {
      displayName: 'SendGrid',
      description: 'Transactional email delivery and marketing',
      connectionMethod: 'api_key',
      icon: '📨',
      metadata: {
        baseUrl: 'https://api.sendgrid.com/v3',
        docsUrl: 'https://docs.sendgrid.com/api-reference',
        dashboardUrl: 'https://app.sendgrid.com',
        rateLimits: 'Based on plan (100-50000 emails/day)',
        capabilities: ['Email', 'Templates', 'Marketing', 'Analytics'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'SG...', description: 'Settings → API Keys' },
        ],
        testConfig: {
          endpoint: 'https://api.sendgrid.com/v3/user/profile',
          authHeader: 'Bearer {{api_key}}',
        },
      },
    },
    mailchimp: {
      displayName: 'Mailchimp',
      description: 'Email marketing and automation',
      connectionMethod: 'api_key',
      icon: '🐵',
      metadata: {
        baseUrl: 'https://<dc>.api.mailchimp.com/3.0',
        docsUrl: 'https://mailchimp.com/developer/marketing/api/',
        dashboardUrl: 'https://admin.mailchimp.com',
        capabilities: ['Campaigns', 'Audiences', 'Automations', 'Templates', 'Reports'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: '...', description: 'Account → Extras → API keys. Note: datacenter is in the key (e.g., us1)' },
        ],
      },
    },
    discord: {
      displayName: 'Discord',
      description: 'Community messaging and bot integration',
      connectionMethod: 'api_key',
      icon: '🎮',
      metadata: {
        baseUrl: 'https://discord.com/api/v10',
        docsUrl: 'https://discord.com/developers/docs',
        dashboardUrl: 'https://discord.com/developers/applications',
        capabilities: ['Messages', 'Channels', 'Guilds', 'Users', 'Webhooks'],
        authFields: [
          { key: 'bot_token', label: 'Bot Token', type: 'password', required: true, placeholder: '...', description: 'Bot → Token (Developer Portal)' },
        ],
      },
    },
    
    // CRM & Sales
    hubspot: {
      displayName: 'HubSpot',
      description: 'CRM, marketing automation, and sales',
      connectionMethod: 'api_key',
      icon: '🔶',
      metadata: {
        baseUrl: 'https://api.hubapi.com',
        docsUrl: 'https://developers.hubspot.com/docs/api/overview',
        dashboardUrl: 'https://app.hubspot.com',
        capabilities: ['Contacts', 'Companies', 'Deals', 'Marketing', 'Tickets'],
        authFields: [
          { key: 'access_token', label: 'Private App Token', type: 'password', required: true, placeholder: 'pat-...', description: 'Settings → Integrations → Private Apps' },
        ],
        testConfig: {
          endpoint: 'https://api.hubapi.com/crm/v3/objects/contacts?limit=1',
          authHeader: 'Bearer {{access_token}}',
        },
      },
    },
    salesforce: {
      displayName: 'Salesforce',
      description: 'Enterprise CRM and sales platform',
      connectionMethod: 'oauth',
      icon: '☁️',
      metadata: {
        baseUrl: 'https://login.salesforce.com/services/oauth2',
        docsUrl: 'https://developer.salesforce.com/docs/apis',
        dashboardUrl: 'https://login.salesforce.com',
        capabilities: ['Accounts', 'Contacts', 'Opportunities', 'Leads', 'Reports'],
        authFields: [
          { key: 'client_id', label: 'Consumer Key', type: 'text', required: true, description: 'Connected App settings' },
          { key: 'client_secret', label: 'Consumer Secret', type: 'password', required: true, description: 'Connected App settings' },
          { key: 'instance_url', label: 'Instance URL', type: 'text', required: true, placeholder: 'https://yourorg.salesforce.com' },
        ],
      },
    },
    pipedrive: {
      displayName: 'Pipedrive',
      description: 'Sales CRM and pipeline management',
      connectionMethod: 'api_key',
      icon: '📈',
      metadata: {
        baseUrl: 'https://api.pipedrive.com/v1',
        docsUrl: 'https://developers.pipedrive.com/docs/api/v1',
        dashboardUrl: 'https://app.pipedrive.com',
        capabilities: ['Deals', 'Persons', 'Organizations', 'Activities', 'Pipelines'],
        authFields: [
          { key: 'api_token', label: 'API Token', type: 'password', required: true, description: 'Settings → Personal preferences → API' },
        ],
      },
    },
    intercom: {
      displayName: 'Intercom',
      description: 'Customer messaging and support platform',
      connectionMethod: 'api_key',
      icon: '💭',
      metadata: {
        baseUrl: 'https://api.intercom.io',
        docsUrl: 'https://developers.intercom.com/docs',
        dashboardUrl: 'https://app.intercom.com',
        capabilities: ['Conversations', 'Contacts', 'Companies', 'Messages', 'Help Center'],
        authFields: [
          { key: 'access_token', label: 'Access Token', type: 'password', required: true, description: 'Settings → Developers → Developer Hub' },
        ],
      },
    },
    zendesk: {
      displayName: 'Zendesk',
      description: 'Customer service and support ticketing',
      connectionMethod: 'api_key',
      icon: '🎫',
      metadata: {
        baseUrl: 'https://{subdomain}.zendesk.com/api/v2',
        docsUrl: 'https://developer.zendesk.com/api-reference/',
        capabilities: ['Tickets', 'Users', 'Organizations', 'Help Center'],
        authFields: [
          { key: 'subdomain', label: 'Subdomain', type: 'text', required: true, placeholder: 'yourcompany', description: 'Your Zendesk subdomain' },
          { key: 'email', label: 'Email', type: 'text', required: true, description: 'Admin email address' },
          { key: 'api_token', label: 'API Token', type: 'password', required: true, description: 'Admin → Channels → API' },
        ],
      },
    },
    
    // Productivity & Docs
    notion: {
      displayName: 'Notion',
      description: 'Workspace, docs, and knowledge management',
      connectionMethod: 'api_key',
      icon: '📝',
      metadata: {
        baseUrl: 'https://api.notion.com/v1',
        docsUrl: 'https://developers.notion.com/docs',
        dashboardUrl: 'https://www.notion.so/my-integrations',
        apiVersion: '2022-06-28',
        capabilities: ['Pages', 'Databases', 'Blocks', 'Users', 'Search'],
        authFields: [
          { key: 'api_key', label: 'Integration Token', type: 'password', required: true, placeholder: 'secret_...', description: 'My Integrations → Your integration → Internal Integration Token' },
        ],
        testConfig: {
          endpoint: 'https://api.notion.com/v1/users/me',
          authHeader: 'Bearer {{api_key}}',
          headers: { 'Notion-Version': '2022-06-28' },
        },
      },
    },
    google_sheets: {
      displayName: 'Google Sheets',
      description: 'Spreadsheet data and automation',
      connectionMethod: 'oauth',
      icon: '📊',
      metadata: {
        baseUrl: 'https://sheets.googleapis.com/v4',
        docsUrl: 'https://developers.google.com/sheets/api',
        dashboardUrl: 'https://console.cloud.google.com/apis',
        capabilities: ['Read/Write Cells', 'Create Sheets', 'Formatting', 'Charts'],
        authFields: [], // OAuth handled automatically via Connect button
        oauthConfig: {
          authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          tokenEndpoint: 'https://oauth2.googleapis.com/token',
          userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
          scopes: ['https://www.googleapis.com/auth/spreadsheets'],
          clientIdEnvVar: 'GOOGLE_CLIENT_ID',
          clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
          authParams: { access_type: 'offline', prompt: 'consent' },
          userEmailPath: 'email',
        },
      },
    },
    google_drive: {
      displayName: 'Google Drive',
      description: 'File storage and document management',
      connectionMethod: 'oauth',
      icon: '📁',
      metadata: {
        baseUrl: 'https://www.googleapis.com/drive/v3',
        docsUrl: 'https://developers.google.com/drive/api',
        dashboardUrl: 'https://console.cloud.google.com/apis',
        capabilities: ['Files', 'Folders', 'Permissions', 'Search'],
        authFields: [], // OAuth handled automatically via Connect button
        oauthConfig: {
          authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          tokenEndpoint: 'https://oauth2.googleapis.com/token',
          userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
          scopes: ['https://www.googleapis.com/auth/drive'],
          clientIdEnvVar: 'GOOGLE_CLIENT_ID',
          clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
          authParams: { access_type: 'offline', prompt: 'consent' },
          userEmailPath: 'email',
        },
      },
    },
    airtable: {
      displayName: 'Airtable',
      description: 'Database and spreadsheet hybrid',
      connectionMethod: 'api_key',
      icon: '📋',
      metadata: {
        baseUrl: 'https://api.airtable.com/v0',
        docsUrl: 'https://airtable.com/developers/web/api',
        dashboardUrl: 'https://airtable.com/create/tokens',
        capabilities: ['Bases', 'Tables', 'Records', 'Views', 'Webhooks'],
        authFields: [
          { key: 'api_key', label: 'Personal Access Token', type: 'password', required: true, placeholder: 'pat...', description: 'Developer Hub → Personal access tokens' },
        ],
        testConfig: {
          endpoint: 'https://api.airtable.com/v0/meta/whoami',
          authHeader: 'Bearer {{api_key}}',
        },
      },
    },
    asana: {
      displayName: 'Asana',
      description: 'Project and task management',
      connectionMethod: 'api_key',
      icon: '✅',
      metadata: {
        baseUrl: 'https://app.asana.com/api/1.0',
        docsUrl: 'https://developers.asana.com/docs',
        dashboardUrl: 'https://app.asana.com/0/developer-console',
        capabilities: ['Tasks', 'Projects', 'Workspaces', 'Teams', 'Tags'],
        authFields: [
          { key: 'access_token', label: 'Personal Access Token', type: 'password', required: true, description: 'My Settings → Apps → Personal Access Tokens' },
        ],
        testConfig: {
          endpoint: 'https://app.asana.com/api/1.0/users/me',
          authHeader: 'Bearer {{access_token}}',
        },
      },
    },
    trello: {
      displayName: 'Trello',
      description: 'Kanban boards and task management',
      connectionMethod: 'api_key',
      icon: '📌',
      metadata: {
        baseUrl: 'https://api.trello.com/1',
        docsUrl: 'https://developer.atlassian.com/cloud/trello/rest/',
        dashboardUrl: 'https://trello.com/power-ups/admin',
        capabilities: ['Boards', 'Lists', 'Cards', 'Members', 'Labels'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'text', required: true, description: 'Power-Up Admin → API Key' },
          { key: 'token', label: 'Token', type: 'password', required: true, description: 'Generate via authorization URL' },
        ],
      },
    },
    monday: {
      displayName: 'Monday.com',
      description: 'Work management and collaboration',
      connectionMethod: 'api_key',
      icon: '📅',
      metadata: {
        baseUrl: 'https://api.monday.com/v2',
        docsUrl: 'https://developer.monday.com/api-reference/docs',
        dashboardUrl: 'https://monday.com',
        capabilities: ['Boards', 'Items', 'Groups', 'Updates', 'Users'],
        authFields: [
          { key: 'api_key', label: 'API Token', type: 'password', required: true, description: 'Profile → Admin → API' },
        ],
      },
    },
    jira: {
      displayName: 'Jira',
      description: 'Issue tracking and project management',
      connectionMethod: 'api_key',
      icon: '🔷',
      metadata: {
        baseUrl: 'https://your-domain.atlassian.net/rest/api/3',
        docsUrl: 'https://developer.atlassian.com/cloud/jira/platform/rest/v3/',
        capabilities: ['Issues', 'Projects', 'Boards', 'Sprints', 'Users'],
        authFields: [
          { key: 'domain', label: 'Domain', type: 'text', required: true, placeholder: 'your-domain.atlassian.net' },
          { key: 'email', label: 'Email', type: 'text', required: true },
          { key: 'api_token', label: 'API Token', type: 'password', required: true, description: 'https://id.atlassian.com/manage/api-tokens' },
        ],
      },
    },
    linear: {
      displayName: 'Linear',
      description: 'Modern issue tracking for engineering teams',
      connectionMethod: 'api_key',
      icon: '📐',
      metadata: {
        baseUrl: 'https://api.linear.app/graphql',
        docsUrl: 'https://developers.linear.app/docs',
        dashboardUrl: 'https://linear.app/settings/api',
        capabilities: ['Issues', 'Projects', 'Cycles', 'Teams', 'Comments'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, description: 'Settings → API → Personal API keys' },
        ],
        testConfig: {
          // Linear uses GraphQL - need POST with query body
          // Auth is just the API key in Authorization header (no Bearer prefix)
          endpoint: 'https://api.linear.app/graphql',
          method: 'POST',
          authHeader: '{{api_key}}', // Linear doesn't use Bearer prefix
          headers: { 'Content-Type': 'application/json' },
          body: '{"query":"{ viewer { id name email } }"}',
          successPath: 'data.viewer.id',
        },
      },
    },
    
    // Email
    gmail: {
      displayName: 'Gmail',
      description: 'Email sending and inbox management',
      connectionMethod: 'oauth',
      icon: '📧',
      metadata: {
        baseUrl: 'https://gmail.googleapis.com/gmail/v1',
        docsUrl: 'https://developers.google.com/gmail/api',
        dashboardUrl: 'https://console.cloud.google.com/apis',
        capabilities: ['Send', 'Read', 'Labels', 'Threads', 'Attachments'],
        authFields: [], // OAuth handled automatically via Connect button
        oauthConfig: {
          authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          tokenEndpoint: 'https://oauth2.googleapis.com/token',
          userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
          scopes: [
            'https://www.googleapis.com/auth/gmail.send',
            'https://www.googleapis.com/auth/gmail.readonly',
            'https://www.googleapis.com/auth/gmail.modify',
          ],
          clientIdEnvVar: 'GOOGLE_CLIENT_ID',
          clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
          authParams: { access_type: 'offline', prompt: 'consent' },
          userEmailPath: 'email',
        },
      },
    },
    outlook: {
      displayName: 'Microsoft Outlook',
      description: 'Microsoft email and calendar',
      connectionMethod: 'oauth',
      icon: '📬',
      metadata: {
        baseUrl: 'https://graph.microsoft.com/v1.0',
        docsUrl: 'https://learn.microsoft.com/en-us/graph/api/overview',
        dashboardUrl: 'https://portal.azure.com/#blade/Microsoft_AAD_RegisteredApps',
        capabilities: ['Email', 'Calendar', 'Contacts', 'Files'],
        authFields: [
          { key: 'client_id', label: 'Application (client) ID', type: 'text', required: true },
          { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
          { key: 'tenant_id', label: 'Directory (tenant) ID', type: 'text', required: true },
        ],
      },
    },
    
    // AI & ML
    openai: {
      displayName: 'OpenAI',
      description: 'GPT models and AI capabilities',
      connectionMethod: 'api_key',
      icon: '🤖',
      metadata: {
        baseUrl: 'https://api.openai.com/v1',
        docsUrl: 'https://platform.openai.com/docs/api-reference',
        dashboardUrl: 'https://platform.openai.com',
        rateLimits: 'Based on tier (60-10000 RPM)',
        capabilities: ['Chat Completions', 'Embeddings', 'Images', 'Audio', 'Assistants'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'sk-...', description: 'API Keys page in dashboard' },
        ],
        testConfig: {
          endpoint: 'https://api.openai.com/v1/models',
          authHeader: 'Bearer {{api_key}}',
        },
      },
    },
    anthropic: {
      displayName: 'Anthropic',
      description: 'Claude AI models',
      connectionMethod: 'api_key',
      icon: '🧠',
      metadata: {
        baseUrl: 'https://api.anthropic.com/v1',
        docsUrl: 'https://docs.anthropic.com/claude/reference',
        dashboardUrl: 'https://console.anthropic.com',
        capabilities: ['Messages', 'Completions'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'sk-ant-...', description: 'Console → API Keys' },
        ],
        testConfig: {
          // Anthropic uses x-api-key header (not Authorization)
          // Test by making a minimal messages request
          endpoint: 'https://api.anthropic.com/v1/messages',
          method: 'POST',
          headers: { 
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
            'x-api-key': '{{api_key}}',
          },
          body: JSON.stringify({
            model: 'claude-3-haiku-20240307',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'hi' }],
          }),
        },
      },
    },
    cohere: {
      displayName: 'Cohere',
      description: 'Enterprise AI and NLP models',
      connectionMethod: 'api_key',
      icon: '🔮',
      metadata: {
        baseUrl: 'https://api.cohere.ai/v1',
        docsUrl: 'https://docs.cohere.com/reference/',
        dashboardUrl: 'https://dashboard.cohere.com',
        capabilities: ['Generate', 'Embed', 'Classify', 'Rerank'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, description: 'Dashboard → API Keys' },
        ],
      },
    },
    gemini: {
      displayName: 'Google Gemini',
      description: 'Google Gemini AI models',
      connectionMethod: 'api_key',
      icon: '💎',
      metadata: {
        baseUrl: 'https://generativelanguage.googleapis.com/v1',
        docsUrl: 'https://ai.google.dev/docs',
        dashboardUrl: 'https://aistudio.google.com/app/apikey',
        rateLimits: 'Based on quota',
        capabilities: ['Generate Content', 'Chat', 'Embeddings', 'Multimodal'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: '...', description: 'Google AI Studio → Get API Key' },
        ],
        testConfig: {
          endpoint: 'https://generativelanguage.googleapis.com/v1/models?key={{api_key}}',
          successPath: 'models',
        },
      },
    },
    google: {
      displayName: 'Google Gemini',
      description: 'Google Gemini AI models (alias for gemini)',
      connectionMethod: 'api_key',
      icon: '💎',
      metadata: {
        baseUrl: 'https://generativelanguage.googleapis.com/v1',
        docsUrl: 'https://ai.google.dev/docs',
        dashboardUrl: 'https://aistudio.google.com/app/apikey',
        rateLimits: 'Based on quota',
        capabilities: ['Generate Content', 'Chat', 'Embeddings', 'Multimodal'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: '...', description: 'Google AI Studio → Get API Key' },
        ],
        testConfig: {
          endpoint: 'https://generativelanguage.googleapis.com/v1/models?key={{api_key}}',
          successPath: 'models',
        },
      },
    },
    replicate: {
      displayName: 'Replicate',
      description: 'Run ML models via API',
      connectionMethod: 'api_key',
      icon: '🔄',
      metadata: {
        baseUrl: 'https://api.replicate.com/v1',
        docsUrl: 'https://replicate.com/docs/reference/http',
        dashboardUrl: 'https://replicate.com/account',
        capabilities: ['Predictions', 'Models', 'Deployments'],
        authFields: [
          { key: 'api_token', label: 'API Token', type: 'password', required: true, description: 'Account Settings → API tokens' },
        ],
      },
    },
    
    // Developer Tools
    github: {
      displayName: 'GitHub',
      description: 'Code hosting and version control',
      connectionMethod: 'api_key',
      icon: '🐙',
      metadata: {
        baseUrl: 'https://api.github.com',
        docsUrl: 'https://docs.github.com/en/rest',
        dashboardUrl: 'https://github.com/settings/tokens',
        capabilities: ['Repos', 'Issues', 'PRs', 'Actions', 'Webhooks'],
        authFields: [
          { key: 'token', label: 'Personal Access Token', type: 'password', required: true, placeholder: 'ghp_...', description: 'Settings → Developer settings → Personal access tokens' },
        ],
        testConfig: {
          endpoint: 'https://api.github.com/user',
          authHeader: 'Bearer {{token}}',
        },
      },
    },
    gitlab: {
      displayName: 'GitLab',
      description: 'DevOps platform and Git hosting',
      connectionMethod: 'api_key',
      icon: '🦊',
      metadata: {
        baseUrl: 'https://gitlab.com/api/v4',
        docsUrl: 'https://docs.gitlab.com/ee/api/',
        dashboardUrl: 'https://gitlab.com/-/profile/personal_access_tokens',
        capabilities: ['Projects', 'Issues', 'MRs', 'Pipelines', 'Users'],
        authFields: [
          { key: 'token', label: 'Personal Access Token', type: 'password', required: true, description: 'User Settings → Access Tokens' },
        ],
      },
    },
    vercel: {
      displayName: 'Vercel',
      description: 'Frontend deployment and hosting',
      connectionMethod: 'api_key',
      icon: '▲',
      metadata: {
        baseUrl: 'https://api.vercel.com',
        docsUrl: 'https://vercel.com/docs/rest-api',
        dashboardUrl: 'https://vercel.com/account/tokens',
        capabilities: ['Deployments', 'Projects', 'Domains', 'Logs'],
        authFields: [
          { key: 'token', label: 'API Token', type: 'password', required: true, description: 'Account Settings → Tokens' },
        ],
      },
    },
    netlify: {
      displayName: 'Netlify',
      description: 'Web hosting and serverless functions',
      connectionMethod: 'api_key',
      icon: '🌐',
      metadata: {
        baseUrl: 'https://api.netlify.com/api/v1',
        docsUrl: 'https://open-api.netlify.com/',
        dashboardUrl: 'https://app.netlify.com/user/applications',
        capabilities: ['Sites', 'Deploys', 'Functions', 'Forms'],
        authFields: [
          { key: 'token', label: 'Personal Access Token', type: 'password', required: true, description: 'User settings → Applications → Personal access tokens' },
        ],
      },
    },
    supabase: {
      displayName: 'Supabase',
      description: 'Open source Firebase alternative',
      connectionMethod: 'api_key',
      icon: '⚡',
      metadata: {
        baseUrl: 'https://<project-ref>.supabase.co',
        docsUrl: 'https://supabase.com/docs/reference/javascript',
        dashboardUrl: 'https://app.supabase.com',
        capabilities: ['Database', 'Auth', 'Storage', 'Functions', 'Realtime'],
        authFields: [
          { key: 'url', label: 'Project URL', type: 'text', required: true, placeholder: 'https://xxx.supabase.co' },
          { key: 'anon_key', label: 'Anon Key', type: 'password', required: true, description: 'Project Settings → API' },
          { key: 'service_role_key', label: 'Service Role Key', type: 'password', required: false, description: 'For admin operations' },
        ],
      },
    },
    firebase: {
      displayName: 'Firebase',
      description: 'Google app development platform',
      connectionMethod: 'api_key',
      icon: '🔥',
      metadata: {
        baseUrl: 'https://firebase.googleapis.com',
        docsUrl: 'https://firebase.google.com/docs/reference/rest',
        dashboardUrl: 'https://console.firebase.google.com',
        capabilities: ['Firestore', 'Auth', 'Storage', 'Functions', 'Hosting'],
        authFields: [
          { key: 'project_id', label: 'Project ID', type: 'text', required: true },
          { key: 'service_account_json', label: 'Service Account JSON', type: 'password', required: true, description: 'Project Settings → Service Accounts → Generate new private key' },
        ],
      },
    },
    aws: {
      displayName: 'AWS',
      description: 'Amazon Web Services cloud platform',
      connectionMethod: 'api_key',
      icon: '☁️',
      metadata: {
        baseUrl: 'https://aws.amazon.com',
        docsUrl: 'https://docs.aws.amazon.com/',
        dashboardUrl: 'https://console.aws.amazon.com',
        capabilities: ['S3', 'Lambda', 'DynamoDB', 'SES', 'SNS', 'SQS'],
        authFields: [
          { key: 'access_key_id', label: 'Access Key ID', type: 'text', required: true, placeholder: 'AKIA...' },
          { key: 'secret_access_key', label: 'Secret Access Key', type: 'password', required: true },
          { key: 'region', label: 'Default Region', type: 'text', required: true, placeholder: 'us-east-1' },
        ],
      },
    },
    
    // Analytics
    mixpanel: {
      displayName: 'Mixpanel',
      description: 'Product analytics and user tracking',
      connectionMethod: 'api_key',
      icon: '📊',
      metadata: {
        baseUrl: 'https://mixpanel.com/api',
        docsUrl: 'https://developer.mixpanel.com/reference',
        dashboardUrl: 'https://mixpanel.com',
        capabilities: ['Events', 'Users', 'Funnels', 'Cohorts'],
        authFields: [
          { key: 'project_token', label: 'Project Token', type: 'text', required: true, description: 'Project Settings → Access Keys' },
          { key: 'api_secret', label: 'API Secret', type: 'password', required: false, description: 'For export/query APIs' },
        ],
      },
    },
    segment: {
      displayName: 'Segment',
      description: 'Customer data platform',
      connectionMethod: 'api_key',
      icon: '📈',
      metadata: {
        baseUrl: 'https://api.segment.io/v1',
        docsUrl: 'https://segment.com/docs/connections/sources/',
        dashboardUrl: 'https://app.segment.com',
        capabilities: ['Track', 'Identify', 'Page', 'Group', 'Alias'],
        authFields: [
          { key: 'write_key', label: 'Write Key', type: 'password', required: true, description: 'Connections → Sources → Settings → API Keys' },
        ],
      },
    },
    amplitude: {
      displayName: 'Amplitude',
      description: 'Product analytics platform',
      connectionMethod: 'api_key',
      icon: '📉',
      metadata: {
        baseUrl: 'https://api.amplitude.com',
        docsUrl: 'https://www.docs.developers.amplitude.com/',
        dashboardUrl: 'https://analytics.amplitude.com',
        capabilities: ['Events', 'Users', 'Charts', 'Cohorts'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'text', required: true, description: 'Settings → Projects → General' },
          { key: 'secret_key', label: 'Secret Key', type: 'password', required: true, description: 'Settings → Projects → General' },
        ],
      },
    },
    
    // E-commerce
    shopify: {
      displayName: 'Shopify',
      description: 'E-commerce platform',
      connectionMethod: 'api_key',
      icon: '🛒',
      metadata: {
        baseUrl: 'https://{store}.myshopify.com/admin/api/2024-01',
        docsUrl: 'https://shopify.dev/docs/api',
        dashboardUrl: 'https://partners.shopify.com',
        capabilities: ['Products', 'Orders', 'Customers', 'Inventory', 'Webhooks'],
        authFields: [
          { key: 'store', label: 'Store Name', type: 'text', required: true, placeholder: 'your-store', description: 'The subdomain from your-store.myshopify.com' },
          { key: 'access_token', label: 'Admin API Access Token', type: 'password', required: true, description: 'Apps → Develop apps → Create app → API credentials' },
        ],
      },
    },
    woocommerce: {
      displayName: 'WooCommerce',
      description: 'WordPress e-commerce',
      connectionMethod: 'api_key',
      icon: '🏪',
      metadata: {
        baseUrl: 'https://{domain}/wp-json/wc/v3',
        docsUrl: 'https://woocommerce.github.io/woocommerce-rest-api-docs/',
        capabilities: ['Products', 'Orders', 'Customers', 'Coupons', 'Reports'],
        authFields: [
          { key: 'store_url', label: 'Store URL', type: 'text', required: true, placeholder: 'https://your-store.com' },
          { key: 'consumer_key', label: 'Consumer Key', type: 'text', required: true, placeholder: 'ck_...' },
          { key: 'consumer_secret', label: 'Consumer Secret', type: 'password', required: true, placeholder: 'cs_...' },
        ],
      },
    },
    
    // Social Media
    twitter: {
      displayName: 'Twitter/X',
      description: 'Social media platform API',
      connectionMethod: 'api_key',
      icon: '🐦',
      metadata: {
        baseUrl: 'https://api.twitter.com/2',
        docsUrl: 'https://developer.twitter.com/en/docs',
        dashboardUrl: 'https://developer.twitter.com/en/portal/dashboard',
        capabilities: ['Tweets', 'Users', 'Timelines', 'DMs'],
        authFields: [
          { key: 'bearer_token', label: 'Bearer Token', type: 'password', required: true, description: 'Developer Portal → Project → Keys and tokens' },
        ],
      },
    },
    linkedin: {
      displayName: 'LinkedIn',
      description: 'Professional network API',
      connectionMethod: 'oauth',
      icon: '💼',
      metadata: {
        baseUrl: 'https://api.linkedin.com/v2',
        docsUrl: 'https://learn.microsoft.com/en-us/linkedin/',
        dashboardUrl: 'https://www.linkedin.com/developers/apps',
        capabilities: ['Posts', 'Profile', 'Connections', 'Company'],
        authFields: [
          { key: 'client_id', label: 'Client ID', type: 'text', required: true },
          { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
        ],
      },
    },
    instagram: {
      displayName: 'Instagram',
      description: 'Instagram Graph API',
      connectionMethod: 'oauth',
      icon: '📸',
      metadata: {
        baseUrl: 'https://graph.instagram.com',
        docsUrl: 'https://developers.facebook.com/docs/instagram-api',
        dashboardUrl: 'https://developers.facebook.com/apps',
        capabilities: ['Media', 'Insights', 'Comments', 'Stories'],
        authFields: [
          { key: 'access_token', label: 'Access Token', type: 'password', required: true, description: 'Long-lived access token from Facebook Developer Portal' },
        ],
      },
    },
    facebook: {
      displayName: 'Facebook',
      description: 'Facebook Graph API',
      connectionMethod: 'oauth',
      icon: '👥',
      metadata: {
        baseUrl: 'https://graph.facebook.com/v18.0',
        docsUrl: 'https://developers.facebook.com/docs/graph-api',
        dashboardUrl: 'https://developers.facebook.com/apps',
        capabilities: ['Pages', 'Posts', 'Ads', 'Insights'],
        authFields: [], // OAuth handled automatically via Connect button
        oauthConfig: {
          authEndpoint: 'https://www.facebook.com/v18.0/dialog/oauth',
          tokenEndpoint: 'https://graph.facebook.com/v18.0/oauth/access_token',
          userInfoEndpoint: 'https://graph.facebook.com/v18.0/me',
          scopes: [
            'email',
            'pages_manage_posts',
            'pages_read_engagement',
            'pages_show_list',
            'public_profile',
          ],
          clientIdEnvVar: 'FACEBOOK_APP_ID',
          clientSecretEnvVar: 'FACEBOOK_APP_SECRET',
          userEmailPath: 'email',
        },
        testConfig: {
          endpoint: 'https://graph.facebook.com/v18.0/me',
          authHeader: 'Bearer {{access_token}}',
          successPath: 'id',
        },
      },
    },
    
    // Storage
    dropbox: {
      displayName: 'Dropbox',
      description: 'Cloud file storage',
      connectionMethod: 'oauth',
      icon: '📦',
      metadata: {
        baseUrl: 'https://api.dropboxapi.com/2',
        docsUrl: 'https://www.dropbox.com/developers/documentation/http/overview',
        dashboardUrl: 'https://www.dropbox.com/developers/apps',
        capabilities: ['Files', 'Folders', 'Sharing', 'Paper'],
        authFields: [
          { key: 'access_token', label: 'Access Token', type: 'password', required: true, description: 'App console → Generate access token' },
        ],
      },
    },
    box: {
      displayName: 'Box',
      description: 'Enterprise cloud content management',
      connectionMethod: 'oauth',
      icon: '📁',
      metadata: {
        baseUrl: 'https://api.box.com/2.0',
        docsUrl: 'https://developer.box.com/reference/',
        dashboardUrl: 'https://app.box.com/developers/console',
        capabilities: ['Files', 'Folders', 'Users', 'Collaborations'],
        authFields: [
          { key: 'client_id', label: 'Client ID', type: 'text', required: true },
          { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
          { key: 'developer_token', label: 'Developer Token', type: 'password', required: false, description: 'For quick testing' },
        ],
      },
    },
    
    // Calendar & Scheduling
    google_calendar: {
      displayName: 'Google Calendar',
      description: 'Calendar and scheduling',
      connectionMethod: 'oauth',
      icon: '📆',
      metadata: {
        baseUrl: 'https://www.googleapis.com/calendar/v3',
        docsUrl: 'https://developers.google.com/calendar/api',
        dashboardUrl: 'https://console.cloud.google.com/apis',
        capabilities: ['Events', 'Calendars', 'Free/Busy', 'Settings'],
        authFields: [], // OAuth handled automatically via Connect button
        oauthConfig: {
          authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          tokenEndpoint: 'https://oauth2.googleapis.com/token',
          userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
          scopes: ['https://www.googleapis.com/auth/calendar'],
          clientIdEnvVar: 'GOOGLE_CLIENT_ID',
          clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
          authParams: { access_type: 'offline', prompt: 'consent' },
          userEmailPath: 'email',
        },
      },
    },
    calendly: {
      displayName: 'Calendly',
      description: 'Scheduling automation',
      connectionMethod: 'api_key',
      icon: '🗓️',
      metadata: {
        baseUrl: 'https://api.calendly.com',
        docsUrl: 'https://developer.calendly.com/api-docs/',
        dashboardUrl: 'https://calendly.com/integrations/api_webhooks',
        capabilities: ['Events', 'Users', 'Invitees', 'Webhooks'],
        authFields: [
          { key: 'api_key', label: 'Personal Access Token', type: 'password', required: true, description: 'Integrations → API & Webhooks' },
        ],
      },
    },
    'cal.com': {
      displayName: 'Cal.com',
      description: 'Open-source scheduling and calendar automation',
      connectionMethod: 'api_key',
      icon: '📅',
      metadata: {
        baseUrl: 'https://api.cal.com/v1',
        docsUrl: 'https://cal.com/docs/api-reference/v1',
        dashboardUrl: 'https://app.cal.com/settings/developer/api-keys',
        capabilities: ['Bookings', 'Events', 'Schedules', 'Webhooks'],
        authFields: [
          { key: 'api_key', label: 'API Key', type: 'password', required: true, description: 'Settings → Developer → API Keys' },
        ],
        testConfig: {
          // Cal.com expects apiKey as query param
          endpoint: 'https://api.cal.com/v1/me?apiKey={{api_key}}',
        },
      },
    },
    
    // Forms & Surveys
    typeform: {
      displayName: 'Typeform',
      description: 'Interactive forms and surveys',
      connectionMethod: 'api_key',
      icon: '📝',
      metadata: {
        baseUrl: 'https://api.typeform.com',
        docsUrl: 'https://developer.typeform.com/',
        dashboardUrl: 'https://admin.typeform.com/account#/section/tokens',
        capabilities: ['Forms', 'Responses', 'Workspaces', 'Themes'],
        authFields: [
          { key: 'access_token', label: 'Personal Access Token', type: 'password', required: true, description: 'Account → Personal tokens' },
        ],
      },
    },
    
    // Databases
    mongodb: {
      displayName: 'MongoDB Atlas',
      description: 'Cloud database service',
      connectionMethod: 'api_key',
      icon: '🍃',
      metadata: {
        baseUrl: 'https://cloud.mongodb.com/api/atlas/v1.0',
        docsUrl: 'https://www.mongodb.com/docs/atlas/api/',
        dashboardUrl: 'https://cloud.mongodb.com',
        capabilities: ['Clusters', 'Data API', 'Search', 'Triggers'],
        authFields: [
          { key: 'public_key', label: 'Public Key', type: 'text', required: true, description: 'Organization → Access Manager → API Keys' },
          { key: 'private_key', label: 'Private Key', type: 'password', required: true },
        ],
      },
    },
    planetscale: {
      displayName: 'PlanetScale',
      description: 'Serverless MySQL platform',
      connectionMethod: 'api_key',
      icon: '🌐',
      metadata: {
        baseUrl: 'https://api.planetscale.com/v1',
        docsUrl: 'https://api-docs.planetscale.com/',
        dashboardUrl: 'https://app.planetscale.com',
        capabilities: ['Databases', 'Branches', 'Deploy Requests', 'Backups'],
        authFields: [
          { key: 'service_token_id', label: 'Service Token ID', type: 'text', required: true },
          { key: 'service_token', label: 'Service Token', type: 'password', required: true, description: 'Organization Settings → Service tokens' },
        ],
      },
    },
  };

  const normalizedProvider = args.provider.toLowerCase().replace(/[\s-]+/g, '_');
  const knownProvider = knownProviders[normalizedProvider];

  // Use provided values or fall back to known provider defaults
  const displayName = args.display_name || knownProvider?.displayName || 
    args.provider.split(/[\s_-]+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const description = args.description || knownProvider?.description || `Integration with ${displayName}`;
  const connectionMethod = args.connection_method || knownProvider?.connectionMethod || 'api_key';

  // Check if already exists
  const existingAccount = await prisma.integrationAccount.findFirst({
    where: {
      workspaceId,
      provider: normalizedProvider,
    },
  });

  if (existingAccount) {
    return {
      success: true,
      result: {
        alreadyExists: true,
        integrationId: existingAccount.id,
        provider: normalizedProvider,
        displayName: existingAccount.displayName,
        message: `${existingAccount.displayName} integration already exists in this workspace.`,
        setupUrl: `/integrations/${existingAccount.id}`,
        nextStep: 'You can configure credentials for this integration on the Integrations page.',
      },
    };
  }

  // Get or create IntegrationProvider (global template)
  let provider;
  const providerSlug = normalizedProvider;
  
  // Try to find existing provider
  provider = await prisma.integrationProvider.findUnique({
    where: { slug: providerSlug },
  });
  
  // Build comprehensive metadata - either from known providers or smart defaults
  let providerMetadata: Record<string, unknown>;
  
  if (knownProvider) {
    providerMetadata = {
      icon: knownProvider.icon,
      ...knownProvider.metadata,
    };
  } else {
    // For unknown providers, generate smart defaults
    providerMetadata = {
      icon: '🔌',
      baseUrl: `https://api.${normalizedProvider.replace(/_/g, '')}.com`,
      docsUrl: `https://docs.${normalizedProvider.replace(/_/g, '')}.com`,
      capabilities: ['API Access'],
      authFields: [
        { key: 'api_key', label: 'API Key', type: 'password', required: true, description: `Your ${displayName} API key` },
      ],
      notes: 'This integration was auto-generated. You may need to update the metadata with correct API details.',
    };
  }
  
  // Create or update IntegrationProvider
  if (!provider) {
    provider = await prisma.integrationProvider.create({
      data: {
        slug: providerSlug,
        name: displayName,
        description: description || knownProvider?.description,
        icon: (providerMetadata.icon as string) || '🔌',
        category: 'other',
        connectionMethod,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        oauthConfig: providerMetadata.oauthConfig ? (providerMetadata.oauthConfig as any) : undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        apiKeyFields: providerMetadata.authFields ? (providerMetadata.authFields as any) : undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        testConfig: providerMetadata.testConfig ? (providerMetadata.testConfig as any) : undefined,
        capabilities: (providerMetadata.capabilities as string[]) || [],
        createdBy: 'agent',
      },
    });
    console.log(`[addIntegration] Created new IntegrationProvider: ${provider.id} (${providerSlug})`);
  } else {
    // Update provider if we have new metadata (but preserve existing if we don't)
    // Always update OAuth config if we have it (even if provider already has one) to ensure it's current
    const updateData: any = {};
    if (providerMetadata.oauthConfig) {
      updateData.oauthConfig = providerMetadata.oauthConfig;
    }
    if (providerMetadata.testConfig && !provider.testConfig) {
      updateData.testConfig = providerMetadata.testConfig;
    }
    if (providerMetadata.authFields && !provider.apiKeyFields) {
      updateData.apiKeyFields = providerMetadata.authFields;
    }
    
    if (Object.keys(updateData).length > 0) {
      provider = await prisma.integrationProvider.update({
        where: { id: provider.id },
        data: updateData,
      });
      console.log(`[addIntegration] Updated IntegrationProvider: ${provider.id}`);
    }
  }

  // Create snapshot metadata from provider
  const { createSnapshotMetadata } = await import('@/lib/integrations/metadata-resolver');
  const snapshotMetadata = createSnapshotMetadata(provider);
  
  // Create IntegrationAccount with snapshot of provider config
  // Type assertion needed because we're adding _snapshot which isn't in IntegrationMetadata type
  const integrationMetadata: Record<string, unknown> = {
    ...providerMetadata,
    _snapshot: snapshotMetadata,
  };

  // Create the integration with full metadata (snapshot)
  let integration;
  try {
    integration = await prisma.integrationAccount.create({
      data: {
        id: randomUUID(),
        workspaceId,
        providerId: provider.id,
        provider: normalizedProvider,
        displayName,
        description,
        connectionMethod,
        isActive: true,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        oauthMetadata: integrationMetadata as any,
      },
    });
    console.log(`[addIntegration] Successfully created integration: ${integration.id} (${normalizedProvider}) with provider snapshot`);
  } catch (error: any) {
    console.error(`[addIntegration] Failed to create integration:`, error);
    return {
      success: false,
      error: `Failed to create integration: ${error.message || 'Unknown database error'}`,
    };
  }

  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const setupUrl = `${baseUrl}/integrations/${integration.id}`;

  // Build rich response with discovered capabilities
  const capabilities = (integrationMetadata.capabilities as string[]) || [];
  const authFields = (integrationMetadata.authFields as Array<{ label: string }>) || [];

  // Check if this provider uses OAuth (has oauthConfig) - works for any OAuth provider
  const hasOAuthConfig = !!(integrationMetadata.oauthConfig);
  const isOAuthProvider = connectionMethod === 'oauth' || hasOAuthConfig;

  // Build action button for OAuth providers
  const actionButton = isOAuthProvider ? {
    label: `Connect ${displayName}`,
    url: setupUrl, // Direct them to the integration page where they can click "Connect"
    type: 'oauth' as const,
  } : undefined;

  return {
    success: true,
    result: {
      created: true,
      integrationId: integration.id,
      provider: normalizedProvider,
      displayName,
      description,
      connectionMethod,
      setupUrl,
      metadata: {
        icon: integrationMetadata.icon,
        baseUrl: integrationMetadata.baseUrl,
        docsUrl: integrationMetadata.docsUrl,
        capabilities,
        requiredCredentials: authFields.length > 0 ? authFields.map(f => f.label) : (isOAuthProvider ? ['OAuth Connection'] : ['API Key']),
      },
      message: isOAuthProvider
        ? `✅ ${displayName} integration created! Click the button below to connect your account.`
        : `✅ Successfully added ${displayName} integration with full API configuration!`,
      nextStep: isOAuthProvider
        ? `Click "Connect ${displayName}" to authorize access.`
        : authFields.length > 0
        ? `To complete setup, add your ${displayName} credentials (${authFields.map(f => f.label).join(', ')}).`
        : `To complete setup, add your ${displayName} API key or credentials.`,
      instructions: isOAuthProvider
        ? [
            '1. Click the "Connect" button below',
            '2. Sign in with your account',
            '3. Authorize access to complete the integration',
          ]
        : [
            `1. Go to the [Integrations page](${setupUrl})`,
            `2. Click "${displayName}" to configure`,
            `3. Add credentials for each environment`,
            integrationMetadata.docsUrl ? `4. Documentation: ${integrationMetadata.docsUrl}` : null,
          ].filter(Boolean),
      capabilities: capabilities.length > 0
        ? `This integration supports: ${capabilities.join(', ')}`
        : undefined,
      actionButton,
    },
  };
}

async function testIntegration(
  args: { integration_id?: string; provider?: string; environment?: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Must have either integration_id or provider
  if (!args.integration_id && !args.provider) {
    return {
      success: false,
      error: 'Please specify either an integration_id or provider name (e.g., "stripe", "slack")',
    };
  }

  const integration = await findIntegration(args, workspaceId) as (Awaited<ReturnType<typeof findIntegration>> & {
    credentials: Array<{
      id: string;
      status: string;
      lastVerifiedAt: Date | null;
      environment: { id: string; name: string; slug: string };
    }>;
  }) | null;

  if (!integration) {
    return {
      success: false,
      error: args.provider 
        ? `No "${args.provider}" integration found in this workspace. Use list_integrations to see available integrations.`
        : 'Integration not found or access denied',
    };
  }

  // Filter credentials by environment if specified
  let credentials = integration.credentials;
  if (args.environment) {
    credentials = credentials.filter(c => 
      c.environment.slug.toLowerCase() === args.environment?.toLowerCase()
    );
  }

  // Check credential status
  const activeCredentials = credentials.filter(c => c.status === 'active');
  const hasActiveCredentials = activeCredentials.length > 0;

  // Build environment status summary
  const envStatuses = integration.credentials.map(c => ({
    environment: c.environment.name,
    slug: c.environment.slug,
    status: c.status,
    lastTested: c.lastVerifiedAt,
  }));

  return {
    success: true,
    result: {
      integrationId: integration.id,
      provider: integration.provider,
      displayName: integration.displayName,
      link: `/integrations/${integration.id}`, // Use this to create clickable links
      isActive: integration.isActive && hasActiveCredentials,
      environments: envStatuses,
      message: args.environment
        ? (credentials.length === 0
          ? `No credentials configured for ${args.environment} environment`
          : hasActiveCredentials
          ? `${integration.displayName} is connected and active in ${args.environment}`
          : `${integration.displayName} credentials need attention in ${args.environment}`)
        : (hasActiveCredentials
          ? `${integration.displayName} is connected and active`
          : integration.credentials.length === 0
          ? `${integration.displayName} has no credentials configured`
          : `${integration.displayName} credentials need to be reconnected`),
    },
  };
}

async function testStep(
  args: { prophecy_id: string; step_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
    include: {
      steps: {
        where: { id: args.step_id },
      },
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  const step = prophecy.steps[0];
  if (!step) {
    return {
      success: false,
      error: 'Step not found',
    };
  }

  const { emitProphecyRunRequested } = await import('@/lib/inngest/emit-run');

  try {
    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId: args.prophecy_id,
        workspaceId,
        createdByUserId: userId,
        triggerType: 'test',
        isTestRun: true,
        status: 'pending',
      },
    });
    await emitProphecyRunRequested({
      runId,
      prophecyId: args.prophecy_id,
      workspaceId,
      userId,
      triggerType: 'test',
      isTestRun: true,
      stepIds: [args.step_id],
    });

    return {
      success: true,
      result: {
        runId,
        status: 'pending',
        stepName: step.stepName,
        message: `Step test queued. Poll GET /api/runs/${runId} for result.`,
      },
    };
  } catch (error: any) {
    return {
      success: false,
      error: `Execution error: ${error.message}`,
    };
  }
}

async function testAllSteps(
  args: { prophecy_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
      },
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  if (prophecy.steps.length === 0) {
    return {
      success: false,
      error: 'No steps to test. Add some steps first!',
    };
  }

  const { emitProphecyRunRequested } = await import('@/lib/inngest/emit-run');

  try {
    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId: args.prophecy_id,
        workspaceId,
        createdByUserId: userId,
        triggerType: 'test',
        isTestRun: true,
        status: 'pending',
      },
    });
    await emitProphecyRunRequested({
      runId,
      prophecyId: args.prophecy_id,
      workspaceId,
      userId,
      triggerType: 'test',
      isTestRun: true,
    });

    return {
      success: true,
      result: {
        runId,
        status: 'pending',
        prophecyName: prophecy.name,
        stepsTotal: prophecy.steps.length,
        message: `Test queued for ${prophecy.steps.length} steps. Poll GET /api/runs/${runId} for result.`,
      },
    };
  } catch (error: any) {
    return {
      success: false,
      error: `Execution error: ${error.message}`,
    };
  }
}

async function publishProphecy(
  args: { prophecy_id: string; environment: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Verify prophecy belongs to workspace
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  // Update prophecy status
  await prisma.prophecy.update({
    where: { id: args.prophecy_id },
    data: {
      status: 'active',
      // In a real implementation, track which environment it's deployed to
    },
  });

  return {
    success: true,
    result: {
      message: `Prophecy published to ${args.environment}`,
      environment: args.environment,
    },
  };
}

async function getProphecyStatus(
  args: { prophecy_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: {
      id: args.prophecy_id,
      workspaceId,
    },
    include: {
      steps: {
        orderBy: { stepOrder: 'asc' },
      },
    },
  });

  if (!prophecy) {
    return {
      success: false,
      error: 'Prophecy not found or access denied',
    };
  }

  return {
    success: true,
    result: {
      id: prophecy.id,
      name: prophecy.name,
      link: `/prophecies/${prophecy.id}`, // Use this to create clickable links
      status: prophecy.status,
      stepCount: prophecy.steps.length,
      steps: prophecy.steps.map((s) => ({
        id: s.id,
        name: s.stepName,
        order: s.stepOrder,
        isEnabled: s.isEnabled,
        validationStatus: s.validationStatus,
      })),
    },
  };
}

async function getStepDetails(
  args: { prophecy_id: string; step_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const step = await prisma.prophecyStep.findFirst({
    where: {
      id: args.step_id,
      prophecy: {
        id: args.prophecy_id,
        workspaceId,
      },
    },
    include: {
      prophecy: {
        select: { name: true },
      },
    },
  });

  if (!step) {
    return {
      success: false,
      error: 'Step not found or access denied',
    };
  }

  return {
    success: true,
    result: {
      id: step.id,
      name: step.stepName,
      description: step.description,
      prophecyId: args.prophecy_id,
      prophecyName: step.prophecy.name,
      order: step.stepOrder,
      code: step.code,
      language: step.language,
      isEnabled: step.isEnabled,
      validationStatus: step.validationStatus,
      parallelGroupId: step.parallelGroupId,
      lastTestedAt: step.lastTestedAt,
    },
  };
}

async function getAvailableData(
  args: { prophecy_id: string; step_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // First get the current step to know its order
  const currentStep = await prisma.prophecyStep.findFirst({
    where: {
      id: args.step_id,
      prophecy: {
        id: args.prophecy_id,
        workspaceId,
      },
    },
  });

  if (!currentStep) {
    return {
      success: false,
      error: 'Step not found or access denied',
    };
  }

  // Then get previous steps
  const previousSteps = await prisma.prophecyStep.findMany({
    where: {
      prophecyId: args.prophecy_id,
      stepOrder: { lt: currentStep.stepOrder },
    },
    orderBy: { stepOrder: 'desc' },
  });

  const step = { ...currentStep, previousSteps };

  // In a real implementation, this would analyze previous step outputs
  return {
    success: true,
    result: {
      message: 'Available data from previous steps',
      previousSteps: step.previousSteps.map((s) => ({
        id: s.id,
        name: s.stepName,
        outputs: ['mock_output_data'], // Would be real data in production
      })),
    },
  };
}

// Environment Management Functions

async function listEnvironments(
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const environments = await prisma.environment.findMany({
    where: { workspaceId },
    orderBy: { sortOrder: 'asc' },
    include: {
      integrationCredentials: { select: { id: true } },
      prophecyVersionDeployments: { select: { id: true } },
    },
  });

  return {
    success: true,
    result: environments.map((env: any) => ({
      id: env.slug,
      name: env.name,
      description: env.description,
      isProduction: env.isProduction,
      credentialCount: env.integrationCredentials?.length || 0,
      deploymentCount: env.prophecyVersionDeployments?.length || 0,
    })),
  };
}

async function createEnvironment(
  args: {
    name: string;
    description?: string;
    base_url?: string;
    is_production?: boolean;
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Generate slug from name
  const slug = args.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  // Check if slug already exists
  const existing = await prisma.environment.findFirst({
    where: { workspaceId, slug },
  });

  if (existing) {
    return {
      success: false,
      error: `An environment with the name "${args.name}" already exists.`,
    };
  }

  // Get max sortOrder
  const maxOrder = await prisma.environment.aggregate({
    where: { workspaceId },
    _max: { sortOrder: true },
  });

  const sortOrder = (maxOrder._max.sortOrder || 0) + 1;

  const environment = await prisma.environment.create({
    data: {
      id: randomUUID(),
      workspaceId,
      name: args.name,
      slug,
      description: args.description || null,
      sortOrder,
      isProduction: args.is_production || false,
      metadata: args.base_url ? { baseUrl: args.base_url } : {},
    },
  });

  return {
    success: true,
    result: {
      id: environment.slug,
      name: environment.name,
      description: environment.description,
      isProduction: environment.isProduction,
      message: `Environment "${args.name}" created successfully!`,
    },
  };
}

async function updateEnvironment(
  args: {
    environment_id: string;
    name?: string;
    description?: string;
    base_url?: string;
    is_production?: boolean;
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const environment = await prisma.environment.findFirst({
    where: { workspaceId, slug: args.environment_id },
  });

  if (!environment) {
    return {
      success: false,
      error: `Environment "${args.environment_id}" not found.`,
    };
  }

  const updateData: Record<string, unknown> = {};

  if (args.name !== undefined) {
    updateData.name = args.name;
    updateData.slug = args.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    // Check for collision
    const existing = await prisma.environment.findFirst({
      where: {
        workspaceId,
        slug: updateData.slug as string,
        id: { not: environment.id },
      },
    });
    if (existing) {
      return {
        success: false,
        error: `An environment with the name "${args.name}" already exists.`,
      };
    }
  }

  if (args.description !== undefined) updateData.description = args.description || null;
  if (args.is_production !== undefined) updateData.isProduction = args.is_production;

  if (args.base_url !== undefined) {
    const existingMetadata = (environment.metadata as Record<string, unknown>) || {};
    updateData.metadata = { ...existingMetadata, baseUrl: args.base_url || undefined };
  }

  const updated = await prisma.environment.update({
    where: { id: environment.id },
    data: updateData,
  });

  return {
    success: true,
    result: {
      id: updated.slug,
      name: updated.name,
      message: `Environment updated successfully!`,
    },
  };
}

async function deleteEnvironment(
  args: { environment_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const environment = await prisma.environment.findFirst({
    where: { workspaceId, slug: args.environment_id },
  });

  if (!environment) {
    return {
      success: false,
      error: `Environment "${args.environment_id}" not found.`,
    };
  }

  // Protect production environments
  if (environment.isProduction) {
    return {
      success: false,
      error: `Cannot delete production environments. Set isProduction to false first.`,
    };
  }

  // Check for active deployments
  const activeDeployments = await prisma.prophecyVersionDeployment.count({
    where: { environmentId: environment.id, status: 'active' },
  });

  if (activeDeployments > 0) {
    return {
      success: false,
      error: `Cannot delete environment with ${activeDeployments} active deployment(s). Please undeploy first.`,
    };
  }

  // Delete credentials first
  await prisma.integrationCredential.deleteMany({
    where: { environmentId: environment.id },
  });

  // Delete the environment
  await prisma.environment.delete({
    where: { id: environment.id },
  });

  return {
    success: true,
    result: {
      message: `Environment "${environment.name}" deleted successfully.`,
    },
  };
}

// Workspace Management Functions

async function listWorkspaces(userId: string): Promise<ToolResult> {
  const memberships = await prisma.workspaceMembership.findMany({
    where: { userId },
    include: {
      workspace: {
        include: {
          _count: { select: { prophecies: true, memberships: true, environments: true } },
        },
      },
    },
  });

  return {
    success: true,
    result: memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      slug: m.workspace.slug,
      role: m.role,
      prophecyCount: m.workspace._count.prophecies,
      memberCount: m.workspace._count.memberships,
      environmentCount: m.workspace._count.environments,
    })),
  };
}

async function createWorkspace(
  args: { name: string },
  userId: string
): Promise<ToolResult> {
  // Generate slug from name
  const baseSlug = args.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  
  // Check for slug uniqueness (within workspaces without org)
  let slug = baseSlug;
  let counter = 1;
  while (await prisma.workspace.findFirst({ where: { slug, organizationId: null } })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const workspace = await prisma.workspace.create({
    data: {
      id: randomUUID(),
      name: args.name,
      slug,
      billingPlan: 'free',
      isActive: true,
      memberships: {
        create: { id: randomUUID(), userId, role: 'owner' },
      },
      environments: {
        create: [
          { id: randomUUID(), name: 'Dev', slug: 'dev', sortOrder: 1, isProduction: false },
          { id: randomUUID(), name: 'Test', slug: 'test', sortOrder: 2, isProduction: false },
          { id: randomUUID(), name: 'Prod', slug: 'prod', sortOrder: 3, isProduction: true },
        ],
      },
    },
  });

  return {
    success: true,
    result: {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      message: `Workspace "${args.name}" created successfully! You are the owner. Default environments (dev, test, prod) have been set up.`,
    },
  };
}

async function updateWorkspace(
  args: { workspace_id: string; name?: string },
  userId: string
): Promise<ToolResult> {
  // Check access
  const membership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId },
  });

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return {
      success: false,
      error: 'Workspace not found or you do not have permission to update it.',
    };
  }

  const updateData: Record<string, unknown> = {};
  
  if (args.name) {
    updateData.name = args.name;
    const baseSlug = args.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    let slug = baseSlug;
    let counter = 1;
    while (true) {
      const existing = await prisma.workspace.findFirst({
        where: { slug, id: { not: args.workspace_id } },
      });
      if (!existing) break;
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
    updateData.slug = slug;
  }

  const updated = await prisma.workspace.update({
    where: { id: args.workspace_id },
    data: updateData,
  });

  return {
    success: true,
    result: {
      id: updated.id,
      name: updated.name,
      message: `Workspace updated successfully!`,
    },
  };
}

async function inviteWorkspaceMember(
  args: { workspace_id: string; email: string; role: 'admin' | 'member' | 'viewer' },
  userId: string
): Promise<ToolResult> {
  // Check access
  const membership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId },
  });

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return {
      success: false,
      error: 'Workspace not found or you do not have permission to invite members.',
    };
  }

  // Only owners can add admins
  if (args.role === 'admin' && membership.role !== 'owner') {
    return {
      success: false,
      error: 'Only workspace owners can add admin members.',
    };
  }

  // Find user by email
  const user = await prisma.user.findUnique({
    where: { email: args.email.toLowerCase() },
  });

  if (!user) {
    return {
      success: false,
      error: `User with email "${args.email}" not found. They must create an account first.`,
    };
  }

  // Check if already a member
  const existing = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId: user.id },
  });

  if (existing) {
    return {
      success: false,
      error: `${args.email} is already a member of this workspace.`,
    };
  }

  // Add member
  await prisma.workspaceMembership.create({
    data: {
      id: randomUUID(),
      workspaceId: args.workspace_id,
      userId: user.id,
      role: args.role,
    },
  });

  return {
    success: true,
    result: {
      email: args.email,
      role: args.role,
      message: `${args.email} has been added to the workspace as ${args.role}.`,
    },
  };
}

async function removeWorkspaceMember(
  args: { workspace_id: string; user_id: string },
  userId: string
): Promise<ToolResult> {
  // Check access
  const membership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId },
  });

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return {
      success: false,
      error: 'Workspace not found or you do not have permission to remove members.',
    };
  }

  // Find the target membership
  const targetMembership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId: args.user_id },
    include: { user: { select: { email: true } } },
  });

  if (!targetMembership) {
    return {
      success: false,
      error: 'Member not found in this workspace.',
    };
  }

  // Can't remove owner
  if (targetMembership.role === 'owner') {
    return {
      success: false,
      error: 'Cannot remove the workspace owner.',
    };
  }

  // Only owners can remove admins
  if (targetMembership.role === 'admin' && membership.role !== 'owner') {
    return {
      success: false,
      error: 'Only workspace owners can remove admin members.',
    };
  }

  await prisma.workspaceMembership.delete({
    where: { id: targetMembership.id },
  });

  return {
    success: true,
    result: {
      message: `${targetMembership.user.email} has been removed from the workspace.`,
    },
  };
}

async function changeWorkspaceMemberRole(
  args: { workspace_id: string; user_id: string; role: 'admin' | 'member' | 'viewer' },
  userId: string
): Promise<ToolResult> {
  // Check access
  const membership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId },
  });

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return {
      success: false,
      error: 'Workspace not found or you do not have permission to change roles.',
    };
  }

  // Find the target membership
  const targetMembership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: args.workspace_id, userId: args.user_id },
    include: { user: { select: { email: true } } },
  });

  if (!targetMembership) {
    return {
      success: false,
      error: 'Member not found in this workspace.',
    };
  }

  // Can't change owner role
  if (targetMembership.role === 'owner') {
    return {
      success: false,
      error: 'Cannot change the role of the workspace owner.',
    };
  }

  // Only owners can change to/from admin
  if ((args.role === 'admin' || targetMembership.role === 'admin') && membership.role !== 'owner') {
    return {
      success: false,
      error: 'Only workspace owners can change admin roles.',
    };
  }

  await prisma.workspaceMembership.update({
    where: { id: targetMembership.id },
    data: { role: args.role },
  });

  return {
    success: true,
    result: {
      email: targetMembership.user.email,
      role: args.role,
      message: `${targetMembership.user.email}'s role has been changed to ${args.role}.`,
    },
  };
}

/**
 * Get credential status for an integration
 */
async function getCredentialStatus(
  args: { integration_id?: string; provider?: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  if (!args.integration_id && !args.provider) {
    return {
      success: false,
      error: 'Please specify either an integration_id or provider name (e.g., "stripe", "slack")',
    };
  }

  const integration = await findIntegration(args, workspaceId) as (Awaited<ReturnType<typeof findIntegration>> & {
    credentials: Array<{
      id: string;
      status: string;
      environmentId: string;
      lastVerifiedAt: Date | null;
      lastTestResult: string | null;
      environment: { id: string; name: string; slug: string };
    }>;
  }) | null;

  if (!integration) {
    return {
      success: false,
      error: args.provider 
        ? `No "${args.provider}" integration found in this workspace.`
        : 'Integration not found or access denied',
    };
  }

  const environments = await prisma.environment.findMany({
    where: { workspaceId },
    orderBy: { sortOrder: 'asc' },
  });

  const credentialStatus = environments.map((env) => {
    const cred = integration.credentials.find((c) => c.environmentId === env.id);
    return {
      environment: env.name,
      environmentSlug: env.slug,
      hasCredentials: !!cred,
      status: cred?.status || 'not_configured',
      lastTested: cred?.lastVerifiedAt?.toISOString() || null,
      testResult: cred?.lastTestResult || null,
    };
  });

  const configuredCount = credentialStatus.filter((c) => c.hasCredentials).length;
  const activeCount = credentialStatus.filter((c) => c.status === 'active').length;

  return {
    success: true,
    result: {
      integrationName: integration.displayName,
      provider: integration.provider,
      summary: `${activeCount}/${environments.length} environments configured and active`,
      environments: credentialStatus,
      needsSetup: configuredCount < environments.length,
      message: configuredCount === 0 
        ? `No credentials configured yet. Use guide_credential_setup to help the user add their API key.`
        : activeCount < configuredCount
          ? `Some credentials need attention - ${configuredCount - activeCount} are not active.`
          : `All configured credentials are active!`,
    },
  };
}

/**
 * Guide user to set up credentials (returns instructions, not actual credentials)
 */
async function guideCredentialSetup(
  args: { integration_id?: string; provider?: string; environment?: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  if (!args.integration_id && !args.provider) {
    return {
      success: false,
      error: 'Please specify either an integration_id or provider name (e.g., "stripe", "slack")',
    };
  }

  const integration = await findIntegration(args, workspaceId, false);

  if (!integration) {
    return {
      success: false,
      error: args.provider 
        ? `No "${args.provider}" integration found in this workspace.`
        : 'Integration not found or access denied',
    };
  }

  // Provider-specific instructions
  const providerGuides: Record<string, { 
    keyName: string; 
    keyFormat: string;
    howToFind: string;
    docsUrl: string;
  }> = {
    stripe: {
      keyName: 'Secret Key',
      keyFormat: 'sk_live_... or sk_test_...',
      howToFind: 'Go to Stripe Dashboard → Developers → API Keys',
      docsUrl: 'https://stripe.com/docs/keys',
    },
    notion: {
      keyName: 'Integration Token',
      keyFormat: 'secret_...',
      howToFind: 'Go to notion.so/my-integrations → Create/select integration → Copy Internal Integration Token',
      docsUrl: 'https://developers.notion.com/docs/getting-started',
    },
    hubspot: {
      keyName: 'Private App Token',
      keyFormat: 'pat-...',
      howToFind: 'Go to HubSpot → Settings → Integrations → Private Apps',
      docsUrl: 'https://developers.hubspot.com/docs/api/private-apps',
    },
    slack: {
      keyName: 'Bot Token',
      keyFormat: 'xoxb-...',
      howToFind: 'Go to api.slack.com/apps → Your App → OAuth & Permissions',
      docsUrl: 'https://api.slack.com/authentication/token-types',
    },
  };

  const guide = providerGuides[integration.provider.toLowerCase()] || {
    keyName: 'API Key',
    keyFormat: 'Varies by provider',
    howToFind: 'Check the provider\'s developer documentation',
    docsUrl: '',
  };

  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const credentialPageUrl = `${baseUrl}/integrations/${args.integration_id}`;

  return {
    success: true,
    result: {
      integrationName: integration.displayName,
      provider: integration.provider,
      environment: args.environment || 'all',
      instructions: [
        `To set up ${integration.displayName} credentials:`,
        ``,
        `1. **Get your ${guide.keyName}**`,
        `   ${guide.howToFind}`,
        `   Format: \`${guide.keyFormat}\``,
        ``,
        `2. **Add credentials in prophecystack**`,
        `   Go to the integration page and click "Configure" for your environment`,
        ``,
        `3. **Test the connection**`,
        `   After saving, click "Test" to verify the credentials work`,
      ].join('\n'),
      docsUrl: guide.docsUrl,
      credentialPageUrl,
      // Security note - we NEVER ask for or handle the actual API key in chat
      securityNote: 'For security, please enter your API key directly in the secure credential form - never share it in chat.',
      action: {
        type: 'navigate',
        url: credentialPageUrl,
        label: `Open ${integration.displayName} Settings`,
      },
    },
  };
}

/**
 * Verify if credentials have been added after guiding user
 */
async function verifyCredentialsAdded(
  args: { integration_id?: string; provider?: string; environment?: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  if (!args.integration_id && !args.provider) {
    return {
      success: false,
      error: 'Please specify either an integration_id or provider name (e.g., "stripe", "slack")',
    };
  }

  const integration = await findIntegration(args, workspaceId) as (Awaited<ReturnType<typeof findIntegration>> & {
    credentials: Array<{
      id: string;
      status: string;
      environmentId: string;
      lastVerifiedAt: Date | null;
      lastTestResult: string | null;
      environment: { id: string; name: string; slug: string };
    }>;
  }) | null;

  if (!integration) {
    return {
      success: false,
      error: args.provider 
        ? `No "${args.provider}" integration found in this workspace.`
        : 'Integration not found or access denied',
    };
  }

  // Filter credentials by environment if specified
  let relevantCreds = integration.credentials;
  if (args.environment) {
    relevantCreds = integration.credentials.filter(
      (c) => c.environment.slug.toLowerCase() === args.environment
    );
  }

  const hasCredentials = relevantCreds.length > 0;
  const hasActiveCredentials = relevantCreds.some((c) => c.status === 'active');
  const hasTestedCredentials = relevantCreds.some((c) => c.lastTestResult === 'success');

  // Build status summary
  const envStatuses = relevantCreds.map((c) => ({
    environment: c.environment.name,
    status: c.status,
    tested: c.lastTestResult === 'success',
    lastTested: c.lastVerifiedAt?.toISOString() || null,
  }));

  // Determine next action
  let nextAction: string;
  let isComplete = false;

  if (!hasCredentials) {
    nextAction = 'Credentials have not been added yet. Please add your API key in the integration settings page.';
  } else if (!hasActiveCredentials) {
    nextAction = 'Credentials were added but are not active. They may be invalid - please verify and update them.';
  } else if (!hasTestedCredentials) {
    nextAction = 'Credentials are saved! Please click "Test" to verify they work correctly.';
  } else {
    nextAction = 'Setup complete! Credentials are configured and verified.';
    isComplete = true;
  }

  return {
    success: true,
    result: {
      integrationName: integration.displayName,
      provider: integration.provider,
      environmentFilter: args.environment || 'all',
      
      // Status summary
      credentialsAdded: hasCredentials,
      credentialsActive: hasActiveCredentials,
      credentialsTested: hasTestedCredentials,
      isComplete,
      
      // Details per environment
      environments: envStatuses,
      
      // What to do next
      nextAction,
      
      // Helpful message for the agent to relay
      message: isComplete
        ? `Great news! ${integration.displayName} is fully configured and ready to use.`
        : hasCredentials
          ? `${integration.displayName} credentials detected but need attention: ${nextAction}`
          : `Still waiting for ${integration.displayName} credentials to be added.`,
    },
  };
}

async function updateIntegrationMetadata(
  args: {
    integration_id?: string;
    provider?: string;
    display_name?: string;
    description?: string;
    base_url?: string;
    api_version?: string;
    docs_url?: string;
    dashboard_url?: string;
    support_url?: string;
    rate_limits?: string;
    capabilities?: string[];
    notes?: string;
    auth_fields?: Array<{
      key: string;
      label: string;
      type: 'password' | 'text';
      required: boolean;
      placeholder?: string;
      description?: string;
    }>;
    test_config?: {
      endpoint: string;
      method?: string;
      auth_header?: string;
      extra_headers?: string; // JSON string of headers
      success_path?: string;
      error_path?: string;
    };
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  console.log('[updateIntegrationMetadata] Called with args:', JSON.stringify(args, null, 2));
  if (!args.integration_id && !args.provider) {
    return {
      success: false,
      error: 'Please specify either an integration_id or provider name (e.g., "stripe", "slack")',
    };
  }

  const integration = await findIntegration(args, workspaceId, false);

  if (!integration) {
    return {
      success: false,
      error: args.provider
        ? `No "${args.provider}" integration found in this workspace.`
        : 'Integration not found or access denied',
    };
  }

  // Build the metadata update object
  const existingMetadata = (integration.oauthMetadata as Record<string, any>) || {};
  const updatedMetadata: Record<string, any> = { ...existingMetadata };

  // Only update fields that were provided
  if (args.base_url !== undefined) updatedMetadata.baseUrl = args.base_url;
  if (args.api_version !== undefined) updatedMetadata.apiVersion = args.api_version;
  if (args.docs_url !== undefined) updatedMetadata.docsUrl = args.docs_url;
  if (args.dashboard_url !== undefined) updatedMetadata.dashboardUrl = args.dashboard_url;
  if (args.support_url !== undefined) updatedMetadata.supportUrl = args.support_url;
  if (args.rate_limits !== undefined) updatedMetadata.rateLimits = args.rate_limits;
  if (args.capabilities !== undefined) updatedMetadata.capabilities = args.capabilities;
  if (args.notes !== undefined) updatedMetadata.notes = args.notes;
  if (args.auth_fields !== undefined) updatedMetadata.authFields = args.auth_fields;
  
  // Handle test configuration
  if (args.test_config !== undefined) {
    // Parse extra_headers if provided as JSON string
    let headers: Record<string, string> | undefined;
    if (args.test_config.extra_headers) {
      try {
        headers = JSON.parse(args.test_config.extra_headers);
      } catch {
        // If not valid JSON, ignore
      }
    }
    
    updatedMetadata.testConfig = {
      endpoint: args.test_config.endpoint,
      method: args.test_config.method,
      authHeader: args.test_config.auth_header,
      headers,
      successPath: args.test_config.success_path,
      errorPath: args.test_config.error_path,
    };
  }

  // Build the data object for updating the integration
  const updateData: Record<string, any> = { oauthMetadata: updatedMetadata };
  
  // Handle display_name and description (direct fields on the model)
  if (args.display_name !== undefined) {
    updateData.displayName = args.display_name;
  }
  if (args.description !== undefined) {
    updateData.description = args.description;
  }

  // Update the integration
  const updatedIntegration = await prisma.integrationAccount.update({
    where: { id: integration.id },
    data: updateData,
  });

  // Build summary of what was updated
  const updatedFields: string[] = [];
  if (args.display_name) updatedFields.push(`Display Name → "${args.display_name}"`);
  if (args.description) updatedFields.push('Description');
  if (args.base_url) updatedFields.push('Base URL');
  if (args.api_version) updatedFields.push('API Version');
  if (args.docs_url) updatedFields.push('Documentation URL');
  if (args.dashboard_url) updatedFields.push('Dashboard URL');
  if (args.support_url) updatedFields.push('Support URL');
  if (args.rate_limits) updatedFields.push('Rate Limits');
  if (args.capabilities) updatedFields.push(`Capabilities (${args.capabilities.length} items)`);
  if (args.notes) updatedFields.push('Notes');
  if (args.auth_fields) updatedFields.push(`Auth Fields (${args.auth_fields.length} fields)`);
  if (args.test_config) updatedFields.push('Test Configuration');

  return {
    success: true,
    result: {
      integrationId: integration.id,
      integrationName: updatedIntegration.displayName,
      description: updatedIntegration.description,
      provider: integration.provider,
      updatedFields,
      metadata: updatedMetadata,
      link: `/integrations/${integration.id}`,
      message: updatedFields.length > 0
        ? `Successfully updated ${updatedIntegration.displayName}: ${updatedFields.join(', ')}`
        : 'No changes were made (no fields provided).',
    },
  };
}

// ============================================
// TRIGGER MANAGEMENT TOOLS
// ============================================

async function listTriggers(
  args: { prophecy_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: { id: args.prophecy_id, workspaceId },
  });

  if (!prophecy) {
    return { success: false, error: 'Prophecy not found or access denied' };
  }

  const triggers = await prisma.prophecyTrigger.findMany({
    where: { prophecyId: args.prophecy_id },
    include: { environment: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const triggerTypeLabels: Record<string, string> = {
    schedule: '⏰ Schedule',
    webhook: '🔗 Webhook',
    api: '🔌 API',
    event: '🔔 Event',
  };

  return {
    success: true,
    result: {
      prophecyName: prophecy.name,
      triggerCount: triggers.length,
      triggers: triggers.map((t) => ({
        id: t.id,
        type: t.triggerType,
        typeLabel: triggerTypeLabels[t.triggerType] || t.triggerType,
        name: t.name,
        environment: t.environment?.name || 'All Environments',
        environmentSlug: t.environment?.slug || null,
        isEnabled: t.isEnabled,
        config: {
          // Schedule config
          cronExpression: t.cronExpression,
          timezone: t.timezone,
          intervalMinutes: t.intervalMinutes,
          // Webhook config
          webhookPath: t.webhookPath,
          authType: t.authType,
          // Event config
          eventSource: t.eventSource,
          eventTypes: t.eventTypes,
        },
        lastTriggeredAt: t.lastTriggeredAt,
      })),
      message: triggers.length === 0
        ? 'No triggers configured yet. Use create_trigger to add one.'
        : `Found ${triggers.length} trigger(s) for "${prophecy.name}"`,
    },
  };
}

async function createTrigger(
  args: {
    prophecy_id: string;
    type: 'schedule' | 'webhook' | 'api' | 'event';
    environment?: string;
    name?: string;
    is_enabled?: boolean;
    config?: Record<string, any>;
    provider?: string; // For webhooks: 'stripe', 'github', etc.
    events?: string[]; // For webhooks: ['customer.subscription.created']
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: { id: args.prophecy_id, workspaceId },
  });

  if (!prophecy) {
    return { success: false, error: 'Prophecy not found or access denied' };
  }

  // Find or create environment - environmentId is required in the database
  let environmentId: string;
  if (args.environment) {
    // User specified an environment - try to find it
    const env = await prisma.environment.findFirst({
      where: { workspaceId, slug: args.environment },
    });
    if (!env) {
      // Try by name as well
      const envByName = await prisma.environment.findFirst({
        where: { 
          workspaceId, 
          name: { equals: args.environment, mode: 'insensitive' } 
        },
      });
      if (!envByName) {
        return { success: false, error: `Environment "${args.environment}" not found. Available environments can be found in workspace settings.` };
      }
      environmentId = envByName.id;
    } else {
      environmentId = env.id;
    }
  } else {
    // No environment specified - find or create a default "dev" environment
    let defaultEnv = await prisma.environment.findFirst({
      where: { 
        workspaceId,
        OR: [
          { slug: 'dev' },
          { slug: 'development' },
          { isProduction: false }
        ]
      },
      orderBy: { sortOrder: 'asc' }
    });
    
    // If no dev environment exists, create one
    if (!defaultEnv) {
      defaultEnv = await prisma.environment.create({
        data: {
          workspaceId,
          name: 'Development',
          slug: 'dev',
          sortOrder: 0,
          isProduction: false,
        }
      });
    }
    environmentId = defaultEnv.id;
  }

  // Generate default name if not provided
  const triggerName = args.name || `${args.type.charAt(0).toUpperCase() + args.type.slice(1)} Trigger`;

  // For webhook triggers, auto-generate a unique webhook path
  let webhookPath: string | undefined;
  let webhookUrl: string | undefined;
  if (args.type === 'webhook') {
    const path = (args.config as any)?.webhookPath || `wh_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    webhookPath = path;
    // Always use the canonical app URL (prophecystack.ai)
    const { getWebhookUrl } = await import('@/lib/utils/app-url');
    webhookUrl = getWebhookUrl(path);
  }

  // Build trigger data based on type
  const triggerData: Record<string, unknown> = {
    id: randomUUID(),
    prophecyId: args.prophecy_id,
    workspaceId,
    triggerType: args.type,
    name: triggerName,
    environmentId,
    isEnabled: args.is_enabled ?? true,
  };

  // Add type-specific config
  if (args.type === 'schedule') {
    // Support both snake_case (from tool schema) and camelCase (for backwards compat)
    triggerData.cronExpression = (args.config as any)?.cron_expression || (args.config as any)?.cronExpression;
    triggerData.timezone = (args.config as any)?.timezone || 'UTC';
    triggerData.intervalMinutes = (args.config as any)?.interval_minutes || (args.config as any)?.intervalMinutes;
  } else if (args.type === 'webhook') {
    triggerData.webhookPath = webhookPath;
    triggerData.authType = (args.config as any)?.authType || 'none';
    triggerData.eventSource = args.provider || (args.config as any)?.eventSource;
    triggerData.eventTypes = args.events || (args.config as any)?.eventTypes;
  } else if (args.type === 'event') {
    triggerData.eventSource = (args.config as any)?.eventSource;
    triggerData.eventTypes = (args.config as any)?.eventTypes;
  }

  let trigger;
  try {
    trigger = await prisma.prophecyTrigger.create({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: triggerData as any,
      include: { environment: { select: { name: true, slug: true } } },
    });
  } catch (error: any) {
    // Handle unique constraint violation - trigger already exists
    if (error?.code === 'P2002') {
      // Find the existing trigger
      const existingTrigger = await prisma.prophecyTrigger.findFirst({
        where: {
          prophecyId: args.prophecy_id,
          environmentId,
          triggerType: args.type,
        },
        include: { environment: { select: { name: true, slug: true } } },
      });
      
      if (existingTrigger) {
        return {
          success: false,
          error: `A ${args.type} trigger already exists for this prophecy in ${existingTrigger.environment?.name || 'this environment'}. Use the update_trigger tool with trigger_id="${existingTrigger.id}" to modify it instead.`,
        };
      }
    }
    // For other errors, return a generic message (don't expose internal details)
    console.error('[createTrigger] Error:', error);
    return {
      success: false,
      error: 'Failed to create trigger. Please try again or check if one already exists.',
    };
  }

  // Build response based on trigger type
  const baseResult = {
    id: trigger.id,
    type: trigger.triggerType,
    name: trigger.name,
    environment: trigger.environment?.name || 'All Environments',
    isEnabled: trigger.isEnabled,
  };

  // For webhooks, include URL and setup instructions
  if (args.type === 'webhook') {
    const provider = args.provider?.toLowerCase();
    
    // Provider-specific setup instructions
    const providerInstructions: Record<string, { dashboardUrl: string; steps: string[] }> = {
      stripe: {
        dashboardUrl: 'https://dashboard.stripe.com/webhooks',
        steps: [
          'Go to Stripe Dashboard → Developers → Webhooks',
          'Click "Add endpoint"',
          `Paste this URL: ${webhookUrl}`,
          `Select event(s): ${args.events?.join(', ') || 'customer.subscription.created'}`,
          'Click "Add endpoint"',
          'Copy the "Signing Secret" (starts with whsec_)',
          'Add it as environment variable: STRIPE_WEBHOOK_SECRET',
        ],
      },
      github: {
        dashboardUrl: 'https://github.com/settings/hooks',
        steps: [
          'Go to your repository → Settings → Webhooks',
          'Click "Add webhook"',
          `Payload URL: ${webhookUrl}`,
          'Content type: application/json',
          'Select the events you want to receive',
          'Click "Add webhook"',
        ],
      },
      slack: {
        dashboardUrl: 'https://api.slack.com/apps',
        steps: [
          'Go to your Slack App → Event Subscriptions',
          'Enable Events',
          `Request URL: ${webhookUrl}`,
          'Subscribe to bot events you want',
          'Save Changes',
        ],
      },
    };

    const instructions = provider && providerInstructions[provider] 
      ? providerInstructions[provider]
      : {
          dashboardUrl: null,
          steps: [
            `Configure your external service to send webhooks to: ${webhookUrl}`,
            'Method: POST',
            'Content-Type: application/json',
          ],
        };

    return {
      success: true,
      result: {
        ...baseResult,
        webhookUrl,
        webhookPath,
        provider: args.provider || 'generic',
        events: args.events,
        setupInstructions: instructions,
        message: `✅ Created webhook trigger! The user needs to configure ${args.provider || 'their external service'} to send webhooks to this URL.`,
        manualStepsRequired: true,
      },
    };
  }

  return {
    success: true,
    result: {
      ...baseResult,
      message: `Created ${args.type} trigger "${triggerName}" for ${trigger.environment?.name || 'all environments'}`,
    },
  };
}

async function updateTrigger(
  args: {
    prophecy_id: string;
    trigger_id: string;
    is_enabled?: boolean;
    name?: string;
    config?: Record<string, any>;
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: { id: args.prophecy_id, workspaceId },
  });

  if (!prophecy) {
    return { success: false, error: 'Prophecy not found or access denied' };
  }

  const trigger = await prisma.prophecyTrigger.findFirst({
    where: { id: args.trigger_id, prophecyId: args.prophecy_id },
  });

  if (!trigger) {
    return { success: false, error: 'Trigger not found' };
  }

  const updateData: Record<string, unknown> = {};
  if (args.is_enabled !== undefined) updateData.isEnabled = args.is_enabled;
  if (args.name !== undefined) updateData.name = args.name;
  
  // Handle type-specific config updates
  if (args.config !== undefined) {
    const config = args.config as Record<string, unknown>;
    if (config.cronExpression !== undefined) updateData.cronExpression = config.cronExpression;
    if (config.timezone !== undefined) updateData.timezone = config.timezone;
    if (config.intervalMinutes !== undefined) updateData.intervalMinutes = config.intervalMinutes;
    if (config.webhookPath !== undefined) updateData.webhookPath = config.webhookPath;
    if (config.authType !== undefined) updateData.authType = config.authType;
    if (config.eventSource !== undefined) updateData.eventSource = config.eventSource;
    if (config.eventTypes !== undefined) updateData.eventTypes = config.eventTypes;
  }

  const updated = await prisma.prophecyTrigger.update({
    where: { id: args.trigger_id },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: updateData as any,
  });

  return {
    success: true,
    result: {
      id: updated.id,
      name: updated.name,
      isEnabled: updated.isEnabled,
      message: `Trigger "${updated.name}" updated successfully`,
    },
  };
}

async function deleteTrigger(
  args: { prophecy_id: string; trigger_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: { id: args.prophecy_id, workspaceId },
  });

  if (!prophecy) {
    return { success: false, error: 'Prophecy not found or access denied' };
  }

  const trigger = await prisma.prophecyTrigger.findFirst({
    where: { id: args.trigger_id, prophecyId: args.prophecy_id },
  });

  if (!trigger) {
    return { success: false, error: 'Trigger not found' };
  }

  await prisma.prophecyTrigger.delete({ where: { id: args.trigger_id } });

  return {
    success: true,
    result: {
      message: `Trigger "${trigger.name}" deleted successfully`,
    },
  };
}

// ============================================
// ENVIRONMENT VARIABLES TOOLS
// ============================================

async function listEnvVariables(
  args: { environment: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const env = await prisma.environment.findFirst({
    where: { workspaceId, slug: args.environment },
  });

  if (!env) {
    return { success: false, error: `Environment "${args.environment}" not found` };
  }

  const variables = (env.variables as Record<string, string>) || {};
  const secrets = (env.secrets as Record<string, string>) || {};

  // Mask secret values
  const maskedSecrets: Record<string, string> = {};
  for (const key of Object.keys(secrets)) {
    maskedSecrets[key] = '••••••••';
  }

  return {
    success: true,
    result: {
      environment: env.name,
      environmentSlug: env.slug,
      variables: Object.entries(variables).map(([key, value]) => ({
        key,
        value,
        isSecret: false,
      })),
      secrets: Object.keys(secrets).map((key) => ({
        key,
        value: '••••••••',
        isSecret: true,
      })),
      totalCount: Object.keys(variables).length + Object.keys(secrets).length,
      message: `Found ${Object.keys(variables).length} variables and ${Object.keys(secrets).length} secrets in ${env.name}`,
    },
  };
}

async function setEnvVariable(
  args: { environment: string; key: string; value: string; is_secret?: boolean },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const env = await prisma.environment.findFirst({
    where: { workspaceId, slug: args.environment },
  });

  if (!env) {
    return { success: false, error: `Environment "${args.environment}" not found` };
  }

  const isSecret = args.is_secret ?? false;
  const fieldName = isSecret ? 'secrets' : 'variables';
  const currentData = ((env as any)[fieldName] as Record<string, string>) || {};

  const updatedData = { ...currentData, [args.key]: args.value };

  await prisma.environment.update({
    where: { id: env.id },
    data: { [fieldName]: updatedData },
  });

  return {
    success: true,
    result: {
      environment: env.name,
      key: args.key,
      isSecret,
      message: isSecret
        ? `Secret "${args.key}" set in ${env.name} (value encrypted)`
        : `Variable "${args.key}" set to "${args.value}" in ${env.name}`,
    },
  };
}

async function deleteEnvVariable(
  args: { environment: string; key: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const env = await prisma.environment.findFirst({
    where: { workspaceId, slug: args.environment },
  });

  if (!env) {
    return { success: false, error: `Environment "${args.environment}" not found` };
  }

  const variables = (env.variables as Record<string, string>) || {};
  const secrets = (env.secrets as Record<string, string>) || {};

  let deleted = false;
  let wasSecret = false;

  if (args.key in variables) {
    delete variables[args.key];
    await prisma.environment.update({
      where: { id: env.id },
      data: { variables },
    });
    deleted = true;
  } else if (args.key in secrets) {
    delete secrets[args.key];
    await prisma.environment.update({
      where: { id: env.id },
      data: { secrets },
    });
    deleted = true;
    wasSecret = true;
  }

  if (!deleted) {
    return {
      success: false,
      error: `Variable "${args.key}" not found in ${env.name}`,
    };
  }

  return {
    success: true,
    result: {
      environment: env.name,
      key: args.key,
      wasSecret,
      message: `${wasSecret ? 'Secret' : 'Variable'} "${args.key}" deleted from ${env.name}`,
    },
  };
}

// ============================================
// RUN PROPHECY TOOL
// ============================================

async function runProphecyManually(
  args: {
    prophecy_id: string;
    environment: string;
    test_mode?: boolean;
    input_data?: Record<string, any>;
  },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: { id: args.prophecy_id, workspaceId },
    include: { steps: { where: { isEnabled: true }, orderBy: { stepOrder: 'asc' } } },
  });

  if (!prophecy) {
    return { success: false, error: 'Prophecy not found or access denied' };
  }

  const env = await prisma.environment.findFirst({
    where: { workspaceId, slug: args.environment },
  });

  if (!env) {
    return { success: false, error: `Environment "${args.environment}" not found` };
  }

  // Check if prophecy is deployed to this environment
  const deployment = await prisma.prophecyVersionDeployment.findFirst({
    where: {
      prophecyId: args.prophecy_id,
      environmentId: env.id,
      status: 'active',
    },
  });

  if (!deployment) {
    return {
      success: false,
      error: `Prophecy "${prophecy.name}" is not deployed to ${env.name}. Please publish it first using publish_prophecy.`,
    };
  }

  if (prophecy.steps.length === 0) {
    return { success: false, error: 'No enabled steps to run' };
  }

  const { emitProphecyRunRequested } = await import('@/lib/inngest/emit-run');

  try {
    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId: args.prophecy_id,
        workspaceId,
        environmentId: env.id,
        createdByUserId: userId,
        triggerType: 'manual',
        isTestRun: args.test_mode ?? false,
        status: 'pending',
      },
    });
    await emitProphecyRunRequested({
      runId,
      prophecyId: args.prophecy_id,
      workspaceId,
      userId,
      environmentId: env.id,
      triggerType: 'manual',
      isTestRun: args.test_mode ?? false,
      testInput: args.input_data,
    });

    return {
      success: true,
      result: {
        runId,
        status: 'pending',
        environment: env.name,
        testMode: args.test_mode ?? false,
        stepsTotal: prophecy.steps.length,
        message: `Run queued for "${prophecy.name}" in ${env.name}. Poll GET /api/runs/${runId} for result.`,
      },
    };
  } catch (error: any) {
    return { success: false, error: `Execution error: ${error.message}` };
  }
}

// ============================================
// TOGGLE STEP ENABLED TOOL
// ============================================

async function toggleStepEnabled(
  args: { prophecy_id: string; step_id: string; is_enabled: boolean },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const step = await prisma.prophecyStep.findFirst({
    where: {
      id: args.step_id,
      prophecyId: args.prophecy_id,
      prophecy: { workspaceId },
    },
    include: { prophecy: true },
  });

  if (!step) {
    return { success: false, error: 'Step not found or access denied' };
  }

  const updated = await prisma.prophecyStep.update({
    where: { id: args.step_id },
    data: {
      isEnabled: args.is_enabled,
      // Reset validation status when re-enabling
      validationStatus: args.is_enabled ? 'untested' : step.validationStatus,
    },
  });

  return {
    success: true,
    result: {
      stepId: updated.id,
      stepName: updated.stepName,
      isEnabled: updated.isEnabled,
      message: args.is_enabled
        ? `✅ Step "${updated.stepName}" enabled - it will now run during execution`
        : `⏸️ Step "${updated.stepName}" disabled - it will be skipped during execution`,
    },
  };
}

// ============================================
// EDIT HISTORY TOOL
// ============================================

async function getEditHistory(
  args: { prophecy_id: string },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  const prophecy = await prisma.prophecy.findFirst({
    where: { id: args.prophecy_id, workspaceId },
  });

  if (!prophecy) {
    return { success: false, error: 'Prophecy not found or access denied' };
  }

  // Get all versions
  const versions = await prisma.prophecyVersion.findMany({
    where: { prophecyId: args.prophecy_id },
    include: {
      deployments: {
        include: { environment: { select: { name: true, slug: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return {
    success: true,
    result: {
      prophecyName: prophecy.name,
      currentVersion: prophecy.currentVersion,
      versionCount: versions.length,
      versions: versions.map((v) => ({
        version: v.version,
        status: v.status,
        createdAt: v.createdAt,
        workflowDefinition: v.workflowDefinition,
        deployments: v.deployments.map((d) => ({
          environment: d.environment.name,
          environmentSlug: d.environment.slug,
          status: d.status,
          deployedAt: d.deployedAt,
        })),
      })),
      message: versions.length === 0
        ? 'No versions published yet. Use publish_prophecy to create a version.'
        : `Found ${versions.length} version(s) of "${prophecy.name}"`,
    },
  };
}

// ============================================
// LIST AI MODELS TOOL
// ============================================

async function listAIModels(
  args: { provider: 'openai' | 'anthropic' | 'google' },
  userId: string,
  workspaceId: string
): Promise<ToolResult> {
  // Find the integration for this provider
  const integration = await prisma.integrationAccount.findFirst({
    where: {
      workspaceId,
      provider: args.provider,
    },
    include: {
      credentials: {
        where: { status: 'active' },
        take: 1,
      },
    },
  });

  if (!integration) {
    return {
      success: false,
      error: `No ${args.provider} integration found. Please add the integration first.`,
    };
  }

  if (!integration.credentials || integration.credentials.length === 0) {
    return {
      success: false,
      error: `No credentials configured for ${args.provider}. Please add API credentials first.`,
    };
  }

  const credential = integration.credentials[0];
  if (!credential.credentialsRef) {
    return { success: false, error: 'No credentials found for this integration' };
  }

  let credentialData: Record<string, string>;
  try {
    const { decryptCredential } = await import('@/lib/crypto');
    const decrypted = decryptCredential(credential.credentialsRef);
    // Try parsing as JSON (for multi-field credentials)
    try {
      credentialData = JSON.parse(decrypted);
    } catch {
      // Old format - single string, treat as api_key
      credentialData = { api_key: decrypted };
    }
  } catch {
    return { success: false, error: 'Failed to decrypt credentials' };
  }

  // Get the API key/token
  const apiKey = credentialData.api_key || credentialData.token || credentialData.apiKey || Object.values(credentialData)[0];

  if (!apiKey) {
    return { success: false, error: 'No API key found in credentials' };
  }

  try {
    let models: { id: string; name?: string; description?: string }[] = [];

    if (args.provider === 'openai') {
      const response = await fetch('https://api.openai.com/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });
      if (!response.ok) {
        return { success: false, error: `OpenAI API error: ${response.status}` };
      }
      const data = await response.json();
      // Filter to chat models and sort by name
      models = (data.data || [])
        .filter((m: any) => m.id.includes('gpt') || m.id.includes('o1') || m.id.includes('o3'))
        .map((m: any) => ({ id: m.id, name: m.id }))
        .sort((a: any, b: any) => a.id.localeCompare(b.id));
    } else if (args.provider === 'google') {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      if (!response.ok) {
        return { success: false, error: `Google API error: ${response.status}` };
      }
      const data = await response.json();
      models = (data.models || [])
        .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m: any) => ({
          id: m.name.replace('models/', ''),
          name: m.displayName,
          description: m.description?.slice(0, 100),
        }))
        .sort((a: any, b: any) => a.id.localeCompare(b.id));
    } else if (args.provider === 'anthropic') {
      // Anthropic doesn't have a models list API, so return known models
      models = [
        { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', description: 'Latest balanced model' },
        { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', description: 'Most capable model' },
        { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet', description: 'Previous generation balanced' },
        { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku', description: 'Fast and efficient' },
        { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus', description: 'Previous most capable' },
      ];
    }

    return {
      success: true,
      result: {
        provider: args.provider,
        modelCount: models.length,
        models: models.slice(0, 30), // Limit to 30 models
        message: `Found ${models.length} models for ${args.provider}. Ask the user which model they want to use.`,
        hint: 'Use the model "id" field when creating steps.',
      },
    };
  } catch (error: any) {
    return {
      success: false,
      error: `Failed to fetch models: ${error.message}`,
    };
  }
}

// ============================================
// Bug/Feature Request Tool
// ============================================

async function createBug(
  args: {
    title: string;
    description: string;
    priority?: 'low' | 'medium' | 'high' | 'critical';
    autoFix?: boolean;
  },
  userId: string
): Promise<ToolResult> {
  try {
    const bug = await prisma.bug.create({
      data: {
        title: args.title,
        description: args.description,
        priority: args.priority || 'medium',
        autoFix: args.autoFix || false,
        createdByUserId: userId,
      },
    });

    const isFeatureRequest = args.title.toLowerCase().includes('[feature request]');

    return {
      success: true,
      result: {
        id: bug.id,
        title: bug.title,
        type: isFeatureRequest ? 'feature_request' : 'bug',
        message: isFeatureRequest
          ? `Feature request submitted! Title: "${args.title}". The team will review this and consider it for future updates.`
          : `Bug reported! ID: ${bug.id}. The team will investigate this.`,
      },
    };
  } catch (error: any) {
    console.error('[Tool Executor] Failed to create bug:', error);
    return {
      success: false,
      error: 'Failed to submit feedback. Please try again.',
    };
  }
}


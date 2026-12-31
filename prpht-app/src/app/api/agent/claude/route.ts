/**
 * Claude SDK Agent Chat Endpoint
 * Handles agent conversations using Claude SDK instead of Gemini
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import type { AgentConversationState, SystemContext } from '@/lib/ai/claude-sdk/agents/types';
import type { ToolExecutorContext } from '@/lib/ai/tool-executor';
import type { ProgressCallback } from '@/lib/ai/claude-sdk/orchestrator/claude-orchestrator';

// Lazy import to catch errors
let createClaudeOrchestrator: any;

export async function POST(req: NextRequest) {
  console.log('[Claude API] Request received');

  // Try to import Claude SDK modules
  try {
    const orchestratorModule = await import('@/lib/ai/claude-sdk/orchestrator/claude-orchestrator');
    createClaudeOrchestrator = orchestratorModule.createClaudeOrchestrator;

    console.log('[Claude API] Modules loaded successfully');
  } catch (importError: any) {
    console.error('[Claude API] Module import error:', importError);
    return NextResponse.json(
      {
        error: 'Failed to load Claude SDK modules',
        details: importError.message,
        stack: importError.stack
      },
      { status: 500 }
    );
  }

  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      console.log('[Claude API] Unauthorized');
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission for agent access
    if (auth.apiKey && !(await checkPermission(auth, 'api:agent') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions - agent access required' }, { status: 403 });
    }

    // Check if Anthropic API key is configured
    if (!process.env.ANTHROPIC_API_KEY) {
      console.log('[Claude API] Missing ANTHROPIC_API_KEY');
      return NextResponse.json(
        {
          error: 'Claude AI agent is not configured. Please set ANTHROPIC_API_KEY in your environment variables.',
          code: 'ANTHROPIC_API_KEY_MISSING',
        },
        { status: 503 }
      );
    }

    console.log('[Claude API] API key found, proceeding...');

    const body = await req.json();
    const { message, context, stream = false } = body;

    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    // Get user with workspace memberships
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      include: {
        workspaceMemberships: {
          include: {
            workspace: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (user.workspaceMemberships.length === 0) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Use workspace from context if provided, otherwise fall back to first workspace
    let workspace = user.workspaceMemberships[0]?.workspace;
    if (context?.workspaceId) {
      const contextWorkspace = user.workspaceMemberships.find(
        m => m.workspaceId === context.workspaceId
      )?.workspace;
      if (contextWorkspace) {
        workspace = contextWorkspace;
      }
    }

    if (!workspace) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Get or create agent persona
    const agentPersona = await prisma.agentPersona.findUnique({
      where: { key: 'prpht_mascot' },
    });

    if (!agentPersona) {
      return NextResponse.json(
        { error: 'Agent persona not found. Please run database seed.' },
        { status: 500 }
      );
    }

    // Get conversation history (stored in database)
    const conversation = await prisma.aIConversation.findFirst({
      where: {
        userId: auth.userId,
        workspaceId: workspace.id,
        agentPersonaId: agentPersona.id,
        status: 'active',
      },
      orderBy: { createdAt: 'desc' },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 50, // Increased to 50 messages for better context retention
        },
      },
    });

    // Get or create conversation
    const conversationId =
      conversation?.id ||
      (
        await prisma.aIConversation.create({
          data: {
            id: crypto.randomUUID(),
            userId: auth.userId,
            workspaceId: workspace.id,
            agentPersonaId: agentPersona.id,
            contextType: context?.contextType || 'general_chat',
            contextRef: context?.prophecyId || null,
            initiatedBy: 'user',
            updatedAt: new Date(),
          },
        })
      ).id;

    // Save user message
    await prisma.aIMessage.create({
      data: {
        id: crypto.randomUUID(),
        conversationId,
        role: 'user',
        content: message,
      },
    });

    // Handle chat using Claude SDK
    return await handleClaudeChat(
      message,
      conversationId,
      user.id,
      workspace.id,
      workspace.name,
      user.email,
      stream,
      user.agentContext || undefined,
      context
    );
  } catch (error: any) {
    console.error('[Claude API] Error:', error);
    console.error('[Claude API] Error stack:', error.stack);
    return NextResponse.json(
      {
        error: error.message || 'Internal server error',
        details: process.env.NODE_ENV === 'development' ? error.stack : undefined
      },
      { status: 500 }
    );
  }
}

/**
 * Handle chat using Claude SDK orchestrator
 */
async function handleClaudeChat(
  message: string,
  conversationId: string,
  userId: string,
  workspaceId: string,
  workspaceName: string,
  userEmail: string,
  stream: boolean = false,
  userContext?: string,
  context?: any
): Promise<NextResponse> {
  try {
    // Build system context with all available context from chips
    const systemContext: SystemContext = {
      userName: userEmail.split('@')[0] || 'User',
      workspaceName,
      workspaceId,
      prophecyId: context?.prophecyId,
      prophecyName: context?.prophecyName,
      stepId: context?.stepId,
      stepName: context?.stepName,
      stepCode: context?.stepCode,
      integrationId: context?.integrationId,
      integrationName: context?.integrationName,
      environmentId: context?.environment,
      // Only include failures if there's an explicit error in the context
      recentFailures: context?.errorMessage
        ? [
            {
              prophecyName: context.prophecyName || 'Unknown',
              stepName: context.stepName || 'Unknown',
              errorMessage: context.errorMessage,
              timestamp: new Date(),
            },
          ]
        : undefined,
      // Include context chips if provided
      contextChips: context?.chips?.map((chip: any) => ({
        type: chip.type,
        id: chip.id,
        name: chip.name,
        addedAt: new Date(chip.addedAt),
      })),
    };

    // Create tool executor context
    const executorContext: ToolExecutorContext = {
      userId,
      workspaceId,
      prophecyId: context?.prophecyId,
    };

    // Create Claude orchestrator
    const orchestrator = createClaudeOrchestrator(
      process.env.ANTHROPIC_API_KEY!,
      executorContext
    );

    // Get or create agent state from conversation
    const state = await getOrCreateAgentState(
      conversationId,
      userId,
      workspaceId,
      systemContext,
      orchestrator
    );

    // If streaming is requested, use Server-Sent Events
    if (stream) {
      const encoder = new TextEncoder();
      const responseStream = new ReadableStream({
        async start(controller) {
          try {
            let accumulatedResponse = '';
            let finalAgentType: string | undefined;
            let finalToolCalls: any[] = [];
            let finalToolResults: any[] = [];

            const onProgress: ProgressCallback = (event) => {
              const data = JSON.stringify(event) + '\n\n';
              controller.enqueue(encoder.encode(`data: ${data}`));
            };

            // Execute the orchestrator with progress callbacks
            const result = await orchestrator.execute(state, message, onProgress);

            finalAgentType = result.agentType;
            finalToolCalls = result.toolCalls || [];
            finalToolResults = result.toolResults || [];
            accumulatedResponse = result.response;

            // Save assistant message with agent type metadata
            await prisma.aIMessage.create({
              data: {
                id: crypto.randomUUID(),
                conversationId,
                role: 'assistant',
                content: result.response,
                toolCalls: {
                  agentType: result.agentType,
                  toolCalls: result.toolCalls,
                  toolResults: result.toolResults,
                } as any,
              },
            });

            // Detect completion status from tool results (same logic as non-streaming)
            let isComplete = false;
            let savedChanges = false;
            let requiresAction: string | null = null;
            let prophecyId: string | null = context?.prophecyId || null;

            if (finalToolResults) {
              for (const toolResult of finalToolResults) {
                if (toolResult.name === 'create_prophecy' && toolResult.result?.id) {
                  prophecyId = toolResult.result.id;
                  savedChanges = true;
                  isComplete = true;
                  requiresAction = 'publish';
                } else if (toolResult.name === 'update_prophecy' || toolResult.name === 'update_step') {
                  savedChanges = true;
                  if (context?.prophecyId) {
                    isComplete = true;
                  }
                } else if (toolResult.name === 'test_prophecy' || toolResult.name === 'test_step') {
                  if (!requiresAction) {
                    requiresAction = 'test';
                  }
                } else if (toolResult.action === 'oauth_required' || toolResult.action === 'credential_setup') {
                  requiresAction = 'configure_integration';
                }
              }
            }

            if (result.state?.isComplete) {
              isComplete = true;
            }

            if (isComplete && !requiresAction) {
              requiresAction = 'none';
            }

            // Send final result
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: 'done',
                  data: {
                    content: accumulatedResponse,
                    agentType: finalAgentType,
                    toolCalls: finalToolCalls,
                    toolResults: finalToolResults,
                    suggestedActions: result.suggestedActions,
                    // Mobile completion flags
                    isComplete,
                    savedChanges,
                    requiresAction,
                    prophecyId,
                  },
                })}\n\n`
              )
            );
            controller.close();
          } catch (error: any) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: 'error', data: { error: error.message } })}\n\n`)
            );
            controller.close();
          }
        },
      });

      return new NextResponse(responseStream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      });
    }

    // Non-streaming: execute the orchestrator
    const result = await orchestrator.execute(state, message);

    // Detect completion status from tool results
    let isComplete = false;
    let savedChanges = false;
    let requiresAction: string | null = null;
    let prophecyId: string | null = context?.prophecyId || null;

    // Check tool results for completion indicators
    if (result.toolResults) {
      for (const toolResult of result.toolResults) {
        // Check if prophecy was created or updated
        if (toolResult.name === 'create_prophecy' && toolResult.result?.id) {
          prophecyId = toolResult.result.id;
          savedChanges = true;
          isComplete = true;
          requiresAction = 'publish';
        } else if (toolResult.name === 'update_prophecy' || toolResult.name === 'update_step') {
          savedChanges = true;
          // For edit mode, completion means changes are saved
          if (context?.prophecyId) {
            isComplete = true;
          }
        } else if (toolResult.name === 'test_prophecy' || toolResult.name === 'test_step') {
          // Testing doesn't mark as complete, but doesn't require action
          if (!requiresAction) {
            requiresAction = 'test';
          }
        } else if (toolResult.action === 'oauth_required' || toolResult.action === 'credential_setup') {
          requiresAction = 'configure_integration';
        }
      }
    }

    // Check if state indicates completion
    if (result.state?.isComplete) {
      isComplete = true;
    }

    // If no specific action required and task is complete, set to 'none'
    if (isComplete && !requiresAction) {
      requiresAction = 'none';
    }

    // Save assistant message with agent type metadata
    await prisma.aIMessage.create({
      data: {
        id: crypto.randomUUID(),
        conversationId,
        role: 'assistant',
        content: result.response,
        toolCalls: {
          agentType: result.agentType,
          toolCalls: result.toolCalls,
          toolResults: result.toolResults,
        } as any,
      },
    });

    return NextResponse.json({
      content: result.response,
      agentType: result.agentType,
      toolCalls: result.toolCalls, // Include tool calls in response
      toolResults: result.toolResults,
      suggestedActions: result.suggestedActions,
      // Mobile completion flags
      isComplete,
      savedChanges,
      requiresAction,
      prophecyId,
    });
  } catch (error: any) {
    console.error('Claude chat error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * Get or create agent state for a conversation
 */
async function getOrCreateAgentState(
  conversationId: string,
  userId: string,
  workspaceId: string,
  systemContext: SystemContext,
  orchestrator: ReturnType<typeof createClaudeOrchestrator>
): Promise<AgentConversationState> {
  // Get conversation with messages
  const conversation = await prisma.aIConversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
        take: 50, // Increased to 50 messages for better context retention
      },
    },
  });

  // If conversation exists, rebuild state
  if (conversation && conversation.messages.length > 0) {
    // Extract last agent type from most recent assistant message
    const lastAssistantMessage = conversation.messages
      .filter(m => m.role === 'assistant')
      .pop();
    const lastAgentType = (lastAssistantMessage?.toolCalls as any)?.agentType || 'router';

    // Build state from conversation
    const state: AgentConversationState = {
      conversationId,
      userId,
      workspaceId,
      currentAgent: lastAgentType,
      previousAgents: [],
      messages: conversation.messages.map(m => ({
        id: m.id,
        role: m.role as 'user' | 'assistant' | 'system',
        content: m.content,
        agentType: (m.toolCalls as any)?.agentType,
        toolResults: (m.toolCalls as any)?.toolResults,
        timestamp: m.createdAt,
      })),
      systemContext,
      completedTasks: [],
      errors: [],
      needsUserInput: false,
      isComplete: false,
      startedAt: conversation.createdAt,
      lastUpdatedAt: new Date(),
    };

    return state;
  }

  // Create new state
  return orchestrator.createInitialState(
    conversationId,
    userId,
    workspaceId,
    systemContext
  );
}

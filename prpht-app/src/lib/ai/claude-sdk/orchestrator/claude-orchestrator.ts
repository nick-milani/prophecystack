/**
 * Claude SDK Orchestrator
 * Multi-agent orchestration using Anthropic's Claude API
 */

import Anthropic from '@anthropic-ai/sdk';
import {
  AgentType,
  AgentConversationState,
  AgentExecutionResult,
  AgentMessage,
  OrchestratorOptions,
  RoutingDecision,
  SystemContext,
  ToolCall,
  ToolResult,
} from '../agents/types';
import { getAgentDefinition } from '../agents/definitions';
import { buildAgentPrompt, extractFocusKeywords } from '../agents/prompts';
import { createPrphtMCPServer, parseMCPToolName } from '../mcp-server/server';
import { ToolExecutorContext } from '../../tool-executor';

// Model mapping for Claude
// See: https://docs.anthropic.com/en/docs/about-claude/models
// Official model strings from Anthropic (Dec 2025):
const MODEL_MAP = {
  haiku: 'claude-haiku-4-5-20251001', // Haiku 4.5 - fast, cheap
  sonnet: 'claude-sonnet-4-5-20250929', // Sonnet 4.5 - most capable, efficient
  opus: 'claude-opus-4-5-20251101', // Opus 4.5 - extended thinking, most capable
} as const;

// Models that support extended thinking
const THINKING_MODELS = ['claude-opus-4-5-20251101', 'claude-sonnet-4-5-20250929'];

// Agents that should use extended thinking for better reasoning
const THINKING_AGENTS: AgentType[] = ['architect', 'integrator', 'coder', 'system_ops'];

/**
 * Progress event callback type
 */
export type ProgressCallback = (event: {
  type: 'thinking' | 'tool_call' | 'tool_result' | 'agent_response' | 'done';
  data?: any;
}) => void;

/**
 * Claude Orchestrator - manages multi-agent conversations
 */
export class ClaudeOrchestrator {
  private client: Anthropic;
  private mcpServer: ReturnType<typeof createPrphtMCPServer>;
  private executorContext: ToolExecutorContext;

  constructor(apiKey: string, executorContext: ToolExecutorContext) {
    this.client = new Anthropic({ apiKey });
    this.executorContext = executorContext;
    this.mcpServer = createPrphtMCPServer(executorContext);
  }

  /**
   * Create initial conversation state
   */
  createInitialState(
    conversationId: string,
    userId: string,
    workspaceId: string,
    systemContext: SystemContext
  ): AgentConversationState {
    return {
      conversationId,
      userId,
      workspaceId,
      currentAgent: 'router',
      previousAgents: [],
      messages: [],
      systemContext,
      completedTasks: [],
      errors: [],
      needsUserInput: false,
      isComplete: false,
      startedAt: new Date(),
      lastUpdatedAt: new Date(),
    };
  }

  /**
   * Execute agent conversation
   */
  async execute(
    state: AgentConversationState,
    userMessage: string,
    onProgress?: ProgressCallback
  ): Promise<AgentExecutionResult> {
    // Add user message to state
    state.messages.push({
      id: `msg-${Date.now()}`,
      role: 'user',
      content: userMessage,
      timestamp: new Date(),
    });

    state.lastUpdatedAt = new Date();

    // Route to appropriate agent
    onProgress?.({ type: 'thinking', data: { message: 'Analyzing request...' } });
    const targetAgent = await this.route(state, userMessage);

    // Execute the target agent with progress callbacks
    const result = await this.executeAgent(state, targetAgent, onProgress);

    onProgress?.({ type: 'done', data: result });
    return result;
  }

  /**
   * Check if message is a confirmation or short follow-up
   */
  private isConfirmationOrFollowUp(message: string, state: AgentConversationState): boolean {
    const trimmed = message.trim().toLowerCase();

    // Explicit confirmation patterns
    const confirmPatterns = [
      /^(yes|yeah|yep|yup|sure|ok|okay|go ahead|do it|please|confirm|proceed|make it so|approved|sounds good|that'?s? (right|correct|good|fine)|go for it)[\s!.]*$/i,
      /^(yes|yeah|yep|yup|sure|ok|okay)[\s,!.]*(please|thanks|thank you)?[\s!.]*$/i,
    ];

    if (confirmPatterns.some(p => p.test(trimmed))) {
      return true;
    }

    // Check if this is a short answer (< 50 chars) following an assistant question
    if (message.length < 50 && state.currentAgent !== 'router') {
      const lastMessage = [...state.messages].reverse().find(m => m.role === 'assistant');
      if (lastMessage) {
        const content = lastMessage.content.toLowerCase();
        if (
          content.includes('?') ||
          content.includes('what should') ||
          content.includes('do you want') ||
          content.includes('would you like') ||
          content.includes('should i')
        ) {
          console.log(`[Router] Short answer to question detected, staying with: ${state.currentAgent}`);
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Route to the appropriate agent
   */
  private async route(
    state: AgentConversationState,
    userMessage: string
  ): Promise<AgentType> {
    // If this is a confirmation or short follow-up, stay with current agent
    if (this.isConfirmationOrFollowUp(userMessage, state) && state.currentAgent !== 'router') {
      console.log(`[Router] Confirmation/follow-up detected, staying with: ${state.currentAgent}`);
      return state.currentAgent;
    }

    const routerAgent = getAgentDefinition('router');

    // Build routing prompt with recent context
    const recentMessages = state.messages
      .slice(-5)
      .map(m => `${m.role}: ${m.content.substring(0, 200)}`)
      .join('\n');

    const routingPrompt = `${routerAgent.systemPrompt}

## Recent Conversation
${recentMessages}

## Current Request
User: ${userMessage}

Determine which agent should handle this. Respond with JSON only.`;

    try {
      const response = await this.client.messages.create({
        model: MODEL_MAP[routerAgent.model],
        max_tokens: routerAgent.maxTokens,
        temperature: routerAgent.temperature,
        messages: [
          {
            role: 'user',
            content: routingPrompt,
          },
        ],
      });

      const content = response.content[0];
      if (content.type === 'text') {
        const decision = this.parseRouterResponse(content.text);
        console.log(`[Router] Routing to: ${decision.agent} (${decision.reason})`);
        return decision.agent;
      }

      return 'guide'; // Fallback
    } catch (error) {
      console.error('[Router] Error:', error);
      return 'guide'; // Fallback
    }
  }

  /**
   * Parse router response to extract agent decision
   */
  private parseRouterResponse(response: string): RoutingDecision {
    try {
      // Try to parse JSON response
      const jsonMatch = response.match(/\{[\s\S]*"agent"[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.agent) {
          return {
            agent: parsed.agent as AgentType,
            reason: parsed.reason || 'No reason provided',
          };
        }
      }
    } catch {
      // Fallback parsing
    }

    // Fallback: look for agent names in response
    const agentNames: AgentType[] = [
      'architect',
      'integrator',
      'coder',
      'reviewer',
      'system_ops',
      'guide',
    ];
    for (const name of agentNames) {
      if (response.toLowerCase().includes(name)) {
        return { agent: name, reason: 'Matched agent name in response' };
      }
    }

    // Default to guide
    return { agent: 'guide', reason: 'Default fallback' };
  }

  /**
   * Execute a specific agent
   */
  private async executeAgent(
    state: AgentConversationState,
    agentType: AgentType,
    onProgress?: ProgressCallback
  ): Promise<AgentExecutionResult> {
    // Track node transition
    if (state.currentAgent !== agentType) {
      state.previousAgents.push(state.currentAgent);
      state.currentAgent = agentType;
    }

    const agent = getAgentDefinition(agentType);

    // Build system prompt with context
    const systemPrompt = buildAgentPrompt(agentType, state.systemContext);

    // Get tools for this agent
    const tools = agent.tools.map(toolName => {
      const mcpTools = this.mcpServer.listTools();
      const tool = mcpTools.find(t => t.name === toolName || `mcp__prpht__${t.name}` === toolName);
      return tool;
    }).filter(Boolean);

    // Build message history for Claude
    const messages = this.buildMessageHistory(state);

    try {
      // Determine if this agent should use extended thinking
      const modelId = MODEL_MAP[agent.model];
      const useThinking = THINKING_AGENTS.includes(agentType) && THINKING_MODELS.includes(modelId);
      
      onProgress?.({ 
        type: 'thinking', 
        data: { 
          agentType,
          message: `Using ${agentType} agent...`,
        } 
      });

      // Build API request - extended thinking gives Claude time to reason through complex tasks
      const requestParams: Parameters<typeof this.client.messages.create>[0] = {
        model: modelId,
        max_tokens: useThinking ? Math.max(agent.maxTokens, 16000) : agent.maxTokens, // Thinking needs more tokens
        system: systemPrompt,
        messages,
        tools: tools.length > 0 ? tools as any : undefined,
      };
      
      // Enable extended thinking for complex agents (architect, integrator, coder, system_ops)
      // This gives Claude time to think through integration auth patterns, code generation, etc.
      if (useThinking) {
        console.log(`[${agentType}] Using extended thinking with ${modelId}`);
        (requestParams as any).thinking = {
          type: 'enabled',
          budget_tokens: 10000, // Allow up to 10k tokens of internal reasoning
        };
        // Temperature must be 1 when using thinking
        requestParams.temperature = 1;
      } else {
        requestParams.temperature = agent.temperature;
      }
      
      // Call Claude API (explicitly not streaming, so we get a Message, not a Stream)
      onProgress?.({ 
        type: 'thinking', 
        data: { 
          agentType,
          message: `Generating response...`,
        } 
      });
      
      const response = await this.client.messages.create({
        ...requestParams,
        stream: false as const,
      });

      // Process response
      let responseText = '';
      let thinkingText = ''; // Extended thinking output (not shown to user, but useful for debugging)
      const toolCalls: ToolCall[] = [];
      const toolResults: ToolResult[] = [];

      // Extract text, thinking, and tool calls
      for (const block of response.content) {
        if (block.type === 'text') {
          responseText += block.text;
          // Emit partial response
          onProgress?.({
            type: 'agent_response',
            data: { content: block.text, isPartial: true },
          });
        } else if ((block as any).type === 'thinking') {
          // Extended thinking - Claude's internal reasoning (logged for debugging, not shown to user)
          // Note: "thinking" is a newer block type not yet in TypeScript definitions
          thinkingText += (block as any).thinking || '';
          console.log(`[${agentType}] Extended thinking: ${thinkingText.slice(0, 500)}...`);
          // Emit thinking update
          onProgress?.({
            type: 'thinking',
            data: { 
              message: 'Analyzing...', 
              thinking: thinkingText.slice(0, 500),
            },
          });
        } else if (block.type === 'tool_use') {
          const toolCall = {
            id: block.id,
            name: parseMCPToolName(block.name),
            arguments: block.input as Record<string, unknown>,
          };
          toolCalls.push(toolCall);
          // Emit tool call event
          onProgress?.({
            type: 'tool_call',
            data: toolCall,
          });
        }
      }

      // Execute tool calls in a loop until Claude stops requesting tools
      // This enables complex multi-step operations to complete in a single user interaction
      let currentResponse = response;
      let currentMessages = messages;
      let iterationCount = 0;
      const MAX_ITERATIONS = 20; // Allow complex multi-step operations
      const allToolCalls: ToolCall[] = [...toolCalls]; // Track all tool calls for logging

      while (toolCalls.length > 0 && iterationCount < MAX_ITERATIONS) {
        iterationCount++;
        console.log(`[${agentType}] Iteration ${iterationCount}/${MAX_ITERATIONS}: Executing ${toolCalls.length} tool call(s): ${toolCalls.map(t => t.name).join(', ')}`);

        // Execute current batch of tool calls
        const currentToolResults: ToolResult[] = [];
        for (const call of toolCalls) {
          // Emit tool call event
          onProgress?.({
            type: 'tool_call',
            data: {
              id: call.id,
              name: call.name,
              arguments: call.arguments,
            },
          });

          try {
            onProgress?.({
              type: 'thinking',
              data: { message: `Executing ${call.name}...` },
            });

            const result = await this.mcpServer.callTool(call.name, call.arguments);

            // Extract text content from MCP response
            let resultText = '';
            if (result.content[0]?.text) {
              resultText = result.content[0].text;
            } else if (typeof result.content === 'string') {
              resultText = result.content;
            } else {
              resultText = JSON.stringify(result.content);
            }

            const toolResult: ToolResult = {
              toolCallId: call.id,
              name: call.name,
              result: resultText,
              error: result.isError ? resultText : undefined,
            };
            currentToolResults.push(toolResult);
            toolResults.push(toolResult); // Keep track of all results

            // Emit tool result event
            onProgress?.({
              type: 'tool_result',
              data: toolResult,
            });
          } catch (error: any) {
            const toolResult: ToolResult = {
              toolCallId: call.id,
              name: call.name,
              result: null,
              error: error.message || 'Tool execution failed',
            };
            currentToolResults.push(toolResult);
            toolResults.push(toolResult);

            // Emit tool result event (error)
            onProgress?.({
              type: 'tool_result',
              data: toolResult,
            });
          }
        }

        // Build follow-up messages with tool results
        // When thinking is ENABLED: KEEP thinking blocks (Claude requires them)
        // When thinking is DISABLED: FILTER OUT thinking blocks (Claude rejects them)
        const assistantContent = useThinking 
          ? currentResponse.content  // Keep thinking blocks
          : currentResponse.content.filter((block: any) => block.type !== 'thinking');  // Remove thinking blocks
        
        const followUpMessages = [
          ...currentMessages,
          {
            role: 'assistant' as const,
            content: assistantContent,
          },
          {
            role: 'user' as const,
            content: currentToolResults.map(tr => ({
              type: 'tool_result' as const,
              tool_use_id: tr.toolCallId,
              content: String(tr.error || tr.result || 'No result'),
              is_error: !!tr.error,
            })),
          },
        ];

        // Build follow-up request params - keep thinking enabled if it was enabled initially
        const followUpParams: Parameters<typeof this.client.messages.create>[0] = {
          model: modelId,
          max_tokens: useThinking ? Math.max(agent.maxTokens, 16000) : agent.maxTokens,
          system: systemPrompt,
          messages: followUpMessages,
          tools: tools.length > 0 ? tools as any : undefined,
          stream: false as const,
        };
        
        if (useThinking) {
          (followUpParams as any).thinking = {
            type: 'enabled',
            budget_tokens: 10000,
          };
          followUpParams.temperature = 1;
        } else {
          followUpParams.temperature = agent.temperature;
        }

        // Get next response from Claude (cast to Message since we set stream: false)
        const followUpResponse = await this.client.messages.create(followUpParams) as Anthropic.Message;

        // Clear tool calls for this iteration and check for new ones
        toolCalls.length = 0;
        
        // Extract text and new tool calls from follow-up response (skip thinking blocks)
        for (const block of followUpResponse.content) {
          if (block.type === 'text') {
            responseText += block.text;
            // Emit partial response
            onProgress?.({
              type: 'agent_response',
              data: { content: block.text, isPartial: true },
            });
          } else if ((block as any).type === 'thinking') {
            // Log thinking but don't include in response
            const thinkingText = ((block as any).thinking || '').slice(0, 300);
            console.log(`[${agentType}] Follow-up thinking: ${thinkingText}...`);
            // Optionally emit thinking updates
            onProgress?.({
              type: 'thinking',
              data: { message: 'Processing...', thinking: thinkingText },
            });
          } else if (block.type === 'tool_use') {
            const newCall = {
              id: block.id,
              name: parseMCPToolName(block.name),
              arguments: block.input as Record<string, unknown>,
            };
            toolCalls.push(newCall);
            allToolCalls.push(newCall); // Track all tool calls
          }
        }

        // Update for next iteration
        currentResponse = followUpResponse;
        currentMessages = followUpMessages;
      }

      // Log summary of execution
      if (iterationCount > 0) {
        console.log(`[${agentType}] Completed ${iterationCount} iteration(s), ${allToolCalls.length} total tool call(s), ${toolResults.filter(tr => !tr.error).length} successful`);
      }

      if (iterationCount >= MAX_ITERATIONS) {
        console.warn(`[${agentType}] Hit max iterations limit (${MAX_ITERATIONS}). Consider breaking this into smaller tasks.`);
        responseText += `\n\n⚠️ I've completed many operations but reached my iteration limit. Let me know if you'd like me to continue with more tasks.`;
      }

      // If still no response text after all tool execution, generate a summary
      if (!responseText.trim() && toolResults.length > 0) {
        const successfulTools = toolResults.filter(tr => !tr.error);
        const failedTools = toolResults.filter(tr => tr.error);
        
        if (successfulTools.length > 0) {
          responseText = `I've completed the following actions:\n`;
          for (const tr of successfulTools) {
            // Try to parse result for more details
            try {
              const parsed = typeof tr.result === 'string' ? JSON.parse(tr.result) : tr.result;
              if (parsed?.name) {
                responseText += `• ${tr.name}: Created "${parsed.name}"\n`;
              } else if (parsed?.message) {
                responseText += `• ${tr.name}: ${parsed.message}\n`;
              } else {
                responseText += `• ${tr.name}: Done\n`;
              }
            } catch {
              responseText += `• ${tr.name}: Done\n`;
            }
          }
        }
        
        if (failedTools.length > 0) {
          responseText += `\nSome actions encountered issues:\n`;
          for (const tr of failedTools) {
            responseText += `• ${tr.name}: ${tr.error}\n`;
          }
        }
      }

      // Add assistant response to state
      state.messages.push({
        id: `msg-${Date.now()}`,
        role: 'assistant',
        content: responseText,
        agentType,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        toolResults: toolResults.length > 0 ? toolResults : undefined,
        timestamp: new Date(),
      });

      // Build suggested actions from tool results
      const suggestedActions = this.extractSuggestedActions(toolResults);

      return {
        state,
        response: responseText,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        toolResults: toolResults.length > 0 ? toolResults : undefined,
        suggestedActions: suggestedActions.length > 0 ? suggestedActions : undefined,
        nextAgent: this.determineNextAgent(state, agentType, toolResults),
        agentType,
      };
    } catch (error: any) {
      console.error(`[${agentType}] Error:`, error);

      // Add error to state
      state.errors.push({
        id: `err-${Date.now()}`,
        agent: agentType,
        message: error.message || 'Unknown error',
        recoverable: true,
        timestamp: new Date(),
      });

      // Return error response
      return {
        state,
        response: `I encountered an issue while processing your request. ${error.message || 'Please try again.'}`,
        nextAgent: 'guide',
        agentType,
      };
    }
  }

  /**
   * Build message history for Claude API
   * Uses smart windowing: prioritizes recent messages but includes older context
   * Similar to Cursor's approach - recent messages get full context, older ones are summarized
   */
  private buildMessageHistory(state: AgentConversationState): Anthropic.MessageParam[] {
    const messages: Anthropic.MessageParam[] = [];

    // Smart context windowing:
    // - Last 20 messages: full context (recent conversation)
    // - Messages 20-50: included but may be summarized if needed
    // - Beyond 50: excluded to stay within token limits
    const MAX_RECENT_MESSAGES = 20; // Full context for recent messages
    const MAX_TOTAL_MESSAGES = 50; // Absolute limit
    
    const allMessages = state.messages;
    const totalMessages = allMessages.length;
    
    // Determine which messages to include
    let messagesToInclude: typeof allMessages;
    if (totalMessages <= MAX_RECENT_MESSAGES) {
      // All messages fit in recent window - include all
      messagesToInclude = allMessages;
    } else if (totalMessages <= MAX_TOTAL_MESSAGES) {
      // Include all messages (they're all within the limit)
      messagesToInclude = allMessages;
    } else {
      // Too many messages - prioritize recent ones
      // Take the most recent MAX_RECENT_MESSAGES for full context
      // Then add a few older messages for continuity (skip middle section to save tokens)
      const recentMessages = allMessages.slice(-MAX_RECENT_MESSAGES);
      const olderMessages = allMessages.slice(0, Math.min(5, totalMessages - MAX_RECENT_MESSAGES)); // First 5 for context
      messagesToInclude = [...olderMessages, ...recentMessages];
    }

    for (let i = 0; i < messagesToInclude.length; i++) {
      const msg = messagesToInclude[i];
      const isLastMessage = i === messagesToInclude.length - 1;
      
      if (msg.role === 'user') {
        let content = msg.content;
        
        // For the last user message, add focus keywords as emphasis
        if (isLastMessage) {
          const focusKeywords = extractFocusKeywords(msg.content);
          if (focusKeywords.length > 0) {
            content = `[FOCUS: ${focusKeywords.join(', ')}]\n\n${msg.content}`;
          }
        }
        
        messages.push({
          role: 'user',
          content,
        });
      } else if (msg.role === 'assistant') {
        // Build content blocks
        const content: any[] = [{ type: 'text', text: msg.content }];

        // Add tool calls if present
        if (msg.toolCalls) {
          for (const call of msg.toolCalls) {
            content.push({
              type: 'tool_use',
              id: call.id,
              name: `mcp__prpht__${call.name}`,
              input: call.arguments,
            });
          }
        }

        messages.push({
          role: 'assistant',
          content,
        });

        // Add tool results as user message ONLY if there are corresponding tool calls
        // This prevents errors when loading old messages that don't have tool calls saved
        if (msg.toolResults && msg.toolResults.length > 0 && msg.toolCalls && msg.toolCalls.length > 0) {
          messages.push({
            role: 'user',
            content: msg.toolResults.map(tr => ({
              type: 'tool_result' as const,
              tool_use_id: tr.toolCallId,
              content: String(tr.error || tr.result || 'No result'),
              is_error: !!tr.error,
            })),
          });
        }
      }
    }

    return messages;
  }

  /**
   * Extract suggested actions from tool results
   */
  private extractSuggestedActions(toolResults: ToolResult[]) {
    return toolResults
      .filter(tr => tr.action === 'oauth_required')
      .map(tr => ({
        type: 'link' as const,
        label: (tr.actionData as any)?.buttonText || 'Connect',
        action: 'oauth',
        data: {
          url: (tr.actionData as any)?.oauthUrl,
          provider: (tr.actionData as any)?.provider,
        },
      }));
  }

  /**
   * Determine next agent based on current state
   */
  private determineNextAgent(
    state: AgentConversationState,
    currentAgent: AgentType,
    toolResults: ToolResult[]
  ): AgentType | undefined {
    // Check if any tool requires user action
    if (toolResults.some(tr => tr.action === 'oauth_required')) {
      state.needsUserInput = true;
      return undefined; // Stay with current agent
    }

    // Handoff patterns
    // Architect → Coder after creating steps
    if (currentAgent === 'architect') {
      const createdSteps = toolResults.filter(tr => tr.name === 'add_step' && !tr.error);
      if (createdSteps.length > 0) {
        return 'coder';
      }
    }

    // Coder → Reviewer after code changes
    if (currentAgent === 'coder') {
      const codeChanges = toolResults.filter(
        tr => (tr.name === 'add_step' || tr.name === 'update_step') && !tr.error
      );
      if (codeChanges.length > 0) {
        return 'reviewer';
      }
    }

    // System Ops → Wait for user
    if (currentAgent === 'system_ops') {
      state.needsUserInput = true;
      return undefined;
    }

    return undefined; // Stay with current agent
  }
}

/**
 * Create orchestrator instance
 */
export function createClaudeOrchestrator(
  apiKey: string,
  context: ToolExecutorContext
): ClaudeOrchestrator {
  return new ClaudeOrchestrator(apiKey, context);
}

/**
 * Claude SDK Agent Types
 * Core type definitions for the multi-agent system
 */

export type AgentType =
  | 'router'
  | 'architect'
  | 'integrator'
  | 'coder'
  | 'reviewer'
  | 'system_ops'
  | 'guide';

export type ModelType = 'haiku' | 'sonnet' | 'opus';

/**
 * Agent definition for Claude SDK
 */
export interface ClaudeAgentDefinition {
  type: AgentType;
  name: string;
  description: string;
  systemPrompt: string;
  tools: string[];
  model: ModelType;
  temperature: number;
  maxTokens: number;
}

/**
 * System context passed to agents
 */
export interface SystemContext {
  userName?: string;
  workspaceName?: string;
  workspaceId: string;
  prophecyId?: string;
  prophecyName?: string;
  stepId?: string;
  stepName?: string;
  stepCode?: string;
  integrationId?: string;
  integrationName?: string;
  environmentId?: string;
  /** Whether request is from mobile app - affects agent behavior (e.g., prompt confirmation) */
  isMobile?: boolean;
  recentFailures?: Array<{
    prophecyName: string;
    stepName: string;
    errorMessage: string;
    timestamp: Date;
  }>;
  contextChips?: Array<{
    type: 'prophecy' | 'step' | 'integration' | 'error' | 'run';
    id: string;
    name: string;
    addedAt: Date;
  }>;
}

/**
 * Agent message
 */
export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  agentType?: AgentType;
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
  timestamp: Date;
}

/**
 * Tool call
 */
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

/**
 * Tool result
 */
export interface ToolResult {
  toolCallId: string;
  name: string;
  result: any;
  error?: string;
  action?: 'oauth_required' | 'credential_setup' | 'confirmation_needed';
  actionData?: any;
}

/**
 * Agent conversation state
 */
export interface AgentConversationState {
  conversationId: string;
  userId: string;
  workspaceId: string;
  currentAgent: AgentType;
  previousAgents: AgentType[];
  messages: AgentMessage[];
  systemContext: SystemContext;
  completedTasks: string[];
  errors: Array<{
    id: string;
    agent: AgentType;
    message: string;
    recoverable: boolean;
    timestamp: Date;
  }>;
  needsUserInput: boolean;
  isComplete: boolean;
  startedAt: Date;
  lastUpdatedAt: Date;
}

/**
 * Routing decision from router agent
 */
export interface RoutingDecision {
  agent: AgentType;
  reason: string;
  confidence?: number;
}

/**
 * Agent execution result
 */
export interface AgentExecutionResult {
  state?: AgentConversationState;
  response: string;
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
  suggestedActions?: Array<{
    type: 'link' | 'button';
    label: string;
    action: string;
    data?: any;
  }>;
  nextAgent?: AgentType;
  agentType: AgentType;
}

/**
 * Agent orchestrator options
 */
export interface OrchestratorOptions {
  apiKey: string;
  userId: string;
  workspaceId: string;
  systemContext: SystemContext;
  existingState?: AgentConversationState;
  streamMode?: boolean;
}

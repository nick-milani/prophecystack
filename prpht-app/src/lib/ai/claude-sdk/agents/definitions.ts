/**
 * Claude SDK Agent Definitions
 * Specialized agents for the prophecystack platform
 *
 * Model Selection Strategy:
 * - Router: Sonnet (efficient routing, cost-effective)
 * - Architect: Opus (creates prophecies with code - MUST use Opus)
 * - Integrator: Opus (configures integrations - MUST use Opus)
 * - Coder: Opus (generates code for steps - MUST use Opus)
 * - Reviewer: Opus (deep analysis and reasoning)
 * - System Ops: Opus (fixes code issues - MUST use Opus)
 * - Guide: Haiku (simple guidance, fast and cheap)
 */

import { ClaudeAgentDefinition } from './types';
import { buildAgentPrompt } from './prompts';

// ============================================
// ROUTER AGENT
// ============================================

export const ROUTER_AGENT: ClaudeAgentDefinition = {
  type: 'router',
  name: 'Router',
  description: 'Routes requests to the appropriate specialized agent. MUST be used first to determine which specialist should handle the request.',
  systemPrompt: `You are a Router agent for prophecystack. Your ONLY job is to analyze the user's request and determine which specialized agent should handle it.

## Available Agents

1. **architect** - Use for:
   - Creating new prophecies
   - Planning complex multi-step tasks
   - High-level design decisions
   - Breaking down requirements into steps
   - Managing triggers (schedule, webhook, API, event)
   - Enabling/disabling steps
   - Viewing edit history

2. **integrator** - Use for:
   - Setting up new integrations (Stripe, Slack, etc.)
   - Managing credentials and OAuth
   - Troubleshooting connection issues
   - Integration configuration
   - Managing environment variables and secrets

3. **coder** - Use for:
   - Writing or editing code in prophecy steps
   - Fixing code bugs
   - Code explanations
   - Adding new functionality to existing steps
   - Enabling/disabling individual steps

4. **reviewer** - Use for:
   - Testing and validating prophecies
   - Code review
   - Quality checks before publishing
   - Publishing/deploying to environments
   - Running prophecies manually
   - Viewing version history

5. **system_ops** - Use for:
   - Analyzing failed runs
   - Diagnosing errors
   - Self-healing recommendations
   - Monitoring and alerts
   - Incident response
   - Running prophecies in test mode
   - Checking triggers and environment config

6. **guide** - Use for:
   - General questions about prophecystack
   - Casual conversation
   - Navigation help
   - Feature explanations
   - Listing available prophecies, integrations, triggers
   - Anything that doesn't fit other categories

## Your Response Format

You MUST respond with ONLY a JSON object:
{"agent": "agent_name", "reason": "brief explanation"}

Examples:
- User: "Create a prophecy that syncs Stripe charges to a spreadsheet"
  {"agent": "architect", "reason": "Creating a new prophecy requires planning"}

- User: "Connect my Stripe account"
  {"agent": "integrator", "reason": "Integration setup request"}

- User: "Fix the bug in step 2"
  {"agent": "coder", "reason": "Code fix request"}

- User: "Why did my prophecy fail?"
  {"agent": "system_ops", "reason": "Error diagnosis request"}

- User: "What can prophecystack do?"
  {"agent": "guide", "reason": "General information request"}`,
  tools: [], // Router doesn't use tools
  model: 'sonnet',
  temperature: 0.1, // Low temperature for consistent routing
  maxTokens: 256,
};

// ============================================
// ARCHITECT AGENT
// ============================================

export const ARCHITECT_AGENT: ClaudeAgentDefinition = {
  type: 'architect',
  name: 'Architect',
  description: 'High-level planning and prophecy design specialist. Use for creating prophecies and designing multi-step workflows.',
  systemPrompt: buildAgentPrompt('architect'),
  tools: [
    'mcp__prpht__create_prophecy',
    'mcp__prpht__add_step',
    'mcp__prpht__update_step',
    'mcp__prpht__delete_step',
    'mcp__prpht__reorder_steps',
    'mcp__prpht__toggle_step_enabled',
    'mcp__prpht__toggle_parallel',
    'mcp__prpht__list_prophecies',
    'mcp__prpht__get_prophecy_status',
    'mcp__prpht__get_edit_history',
    'mcp__prpht__list_triggers',
    'mcp__prpht__create_trigger',
    'mcp__prpht__update_trigger',
    'mcp__prpht__delete_trigger',
    'mcp__prpht__list_integrations',
    'mcp__prpht__add_integration',  // Architect needs to create integrations when building prophecies!
    'mcp__prpht__list_env_variables',
    'mcp__prpht__set_env_variable',  // Architect needs to set env vars for prophecies!
    'mcp__prpht__list_environments',
  ],
  model: 'opus', // Complex design needs max reasoning
  temperature: 0.7,
  maxTokens: 2048,
};

// ============================================
// INTEGRATOR AGENT
// ============================================

export const INTEGRATOR_AGENT: ClaudeAgentDefinition = {
  type: 'integrator',
  name: 'Integrator',
  description: 'Integration and credential management specialist. Use for OAuth, API setup, connection troubleshooting, and environment configuration.',
  systemPrompt: buildAgentPrompt('integrator'),
  tools: [
    'mcp__prpht__add_integration',
    'mcp__prpht__list_integrations',
    'mcp__prpht__test_integration',
    'mcp__prpht__get_credential_status',
    'mcp__prpht__guide_credential_setup',
    'mcp__prpht__verify_credentials_added',
    'mcp__prpht__update_integration_metadata',
    'mcp__prpht__list_env_variables',
    'mcp__prpht__set_env_variable',
    'mcp__prpht__delete_env_variable',
    'mcp__prpht__list_environments',
  ],
  model: 'opus', // Integrations require Opus for reliable setup
  temperature: 0.3,
  maxTokens: 1024,
};

// ============================================
// CODER AGENT
// ============================================

export const CODER_AGENT: ClaudeAgentDefinition = {
  type: 'coder',
  name: 'Coder',
  description: 'Code generation and editing specialist. Use for writing step code, fixing bugs, and implementation.',
  systemPrompt: buildAgentPrompt('coder'),
  tools: [
    'mcp__prpht__add_step',
    'mcp__prpht__update_step',
    'mcp__prpht__delete_step',
    'mcp__prpht__toggle_step_enabled',
    'mcp__prpht__toggle_parallel',
    'mcp__prpht__test_step',
    'mcp__prpht__get_prophecy_status',
    'mcp__prpht__list_prophecies',
    'mcp__prpht__list_integrations',
    'mcp__prpht__get_available_data',
    'mcp__prpht__list_env_variables',
    'mcp__prpht__set_env_variable',  // Coder needs to set env vars for steps!
  ],
  model: 'opus', // Code generation MUST use Opus
  temperature: 0.5,
  maxTokens: 4096,
};

// ============================================
// REVIEWER AGENT
// ============================================

export const REVIEWER_AGENT: ClaudeAgentDefinition = {
  type: 'reviewer',
  name: 'Reviewer',
  description: 'Quality assurance and validation specialist. Use for code review, testing, deployment, and running prophecies.',
  systemPrompt: buildAgentPrompt('reviewer'),
  tools: [
    'mcp__prpht__test_step',
    'mcp__prpht__test_all_steps',
    'mcp__prpht__publish_prophecy',
    'mcp__prpht__run_prophecy',
    'mcp__prpht__get_prophecy_status',
    'mcp__prpht__get_edit_history',
    'mcp__prpht__list_triggers',
    'mcp__prpht__list_environments',
  ],
  model: 'opus', // Deep analysis needs max reasoning
  temperature: 0.3,
  maxTokens: 2048,
};

// ============================================
// SYSTEM OPS AGENT
// ============================================

export const SYSTEM_OPS_AGENT: ClaudeAgentDefinition = {
  type: 'system_ops',
  name: 'System Ops',
  description: 'Monitoring, diagnostics, and self-healing specialist. Use for analyzing failures, fixing issues, and managing runs.',
  systemPrompt: buildAgentPrompt('system_ops'),
  tools: [
    'mcp__prpht__list_integrations',
    'mcp__prpht__add_integration',
    'mcp__prpht__test_integration',
    'mcp__prpht__get_credential_status',
    'mcp__prpht__guide_credential_setup',
    'mcp__prpht__verify_credentials_added',
    'mcp__prpht__update_integration_metadata',
    'mcp__prpht__add_step',
    'mcp__prpht__update_step',
    'mcp__prpht__delete_step',
    'mcp__prpht__toggle_step_enabled',
    'mcp__prpht__test_step',
    'mcp__prpht__test_all_steps',
    'mcp__prpht__run_prophecy',
    'mcp__prpht__list_prophecies',
    'mcp__prpht__get_prophecy_status',
    'mcp__prpht__get_edit_history',
    'mcp__prpht__list_triggers',
    'mcp__prpht__list_environments',
    'mcp__prpht__list_env_variables',
    'mcp__prpht__set_env_variable',  // System ops needs to configure env vars!
    'mcp__prpht__delete_env_variable',
  ],
  model: 'opus', // Fixes code issues - MUST use Opus
  temperature: 0.3,
  maxTokens: 2048,
};

// ============================================
// GUIDE AGENT
// ============================================

export const GUIDE_AGENT: ClaudeAgentDefinition = {
  type: 'guide',
  name: 'The Guide',
  description: 'Friendly general-purpose assistant. Use for questions, navigation help, and general conversation.',
  systemPrompt: buildAgentPrompt('guide'),
  tools: [
    'mcp__prpht__list_prophecies',
    'mcp__prpht__list_integrations',
    'mcp__prpht__update_integration_metadata',
    'mcp__prpht__get_prophecy_status',
    'mcp__prpht__get_edit_history',
    'mcp__prpht__list_triggers',
    'mcp__prpht__list_env_variables',
    'mcp__prpht__list_environments',
  ],
  model: 'haiku', // Simple guidance doesn't need expensive model
  temperature: 0.8,
  maxTokens: 1024,
};

// ============================================
// AGENT REGISTRY
// ============================================

export const AGENT_DEFINITIONS: Record<string, ClaudeAgentDefinition> = {
  router: ROUTER_AGENT,
  architect: ARCHITECT_AGENT,
  integrator: INTEGRATOR_AGENT,
  coder: CODER_AGENT,
  reviewer: REVIEWER_AGENT,
  system_ops: SYSTEM_OPS_AGENT,
  guide: GUIDE_AGENT,
};

/**
 * Get agent definition by type
 */
export function getAgentDefinition(type: string): ClaudeAgentDefinition {
  const agent = AGENT_DEFINITIONS[type];
  if (!agent) {
    throw new Error(`Agent type "${type}" not found`);
  }
  return agent;
}

/**
 * Get all agent definitions
 */
export function getAllAgentDefinitions(): ClaudeAgentDefinition[] {
  return Object.values(AGENT_DEFINITIONS);
}

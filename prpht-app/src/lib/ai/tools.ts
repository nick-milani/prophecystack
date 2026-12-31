/**
 * Tool definitions for Gemini function calling
 * These tools allow the AI agent to interact with the prophecystack platform
 */

import { z } from 'zod';

// Prophecy Management Tools
export const createProphecyTool = {
  name: 'create_prophecy',
  description: 'Create a new Prophecy (workflow). Use this when the user wants to start building a new prophecy.',
  parameters: z.object({
    name: z.string().describe('The name of the Prophecy'),
    description: z.string().describe('A brief description of what this Prophecy does'),
  }),
};

export const addStepTool = {
  name: 'add_step',
  description: 'Add a new step to a Prophecy. Use this when the user wants to add a step to their prophecy. ALWAYS include a description.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to add the step to'),
    name: z.string().describe('The name/title of the step'),
    description: z.string().describe('A description of what this step does (1-2 sentences, ALWAYS provide this)'),
    code: z.string().optional().describe('The code to execute in this step (JavaScript, TypeScript, or Python). For computer-use steps, this is the instruction text (natural language).'),
    language: z.enum(['javascript', 'typescript', 'python', 'computer-use']).default('javascript').describe('The programming language (use "computer-use" for AI-powered browser automation)'),
    order: z.number().optional().describe('The position in the prophecy (0-based index). If not provided, appends to end.'),
  }),
};

export const removeStepTool = {
  name: 'remove_step',
  description: 'Remove a step from a Prophecy. Use this when the user wants to delete a step.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to remove'),
  }),
};

export const updateStepTool = {
  name: 'update_step',
  description: 'Update an existing step in a Prophecy. Use this to modify step code, name, or other properties. ALWAYS include a description when updating code.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to update'),
    name: z.string().optional().describe('New name for the step'),
    description: z.string().optional().describe('New description explaining what this step does (ALWAYS provide when updating code)'),
    code: z.string().optional().describe('New code for the step'),
    language: z.enum(['javascript', 'typescript', 'python', 'computer-use']).optional().describe('Programming language (use "computer-use" for AI-powered browser automation)'),
  }),
};

export const reorderStepsTool = {
  name: 'reorder_steps',
  description: 'Change the order of steps in a Prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_ids: z.array(z.string()).describe('Array of step IDs in the new order'),
  }),
};

export const toggleParallelTool = {
  name: 'toggle_parallel',
  description: 'Make a step run in parallel with the previous step, or remove parallel execution.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to toggle'),
  }),
};

// Integration Management Tools
export const listIntegrationsTool = {
  name: 'list_integrations',
  description: 'List all connected integrations/APIs for the current workspace.',
  parameters: z.object({}),
};

export const addIntegrationTool = {
  name: 'add_integration',
  description: 'Add a new integration to the workspace. Creates the integration record and returns setup instructions. The user will need to configure credentials through the UI. Supports any provider (Stripe, Notion, Slack, Gmail, HubSpot, custom APIs, etc.).',
  parameters: z.object({
    provider: z.string().describe('The integration provider name (e.g., "stripe", "notion", "slack", "gmail", "hubspot", "openai")'),
    display_name: z.string().optional().describe('Display name for the integration (defaults to provider name capitalized)'),
    description: z.string().optional().describe('Description of what this integration is used for'),
    connection_method: z.enum(['oauth', 'api_key', 'manual']).optional().default('api_key').describe('How credentials are provided: oauth (OAuth flow), api_key (API key/token), manual (custom setup)'),
  }),
};

export const testIntegrationTool = {
  name: 'test_integration',
  description: 'Test if an integration connection is working properly. You can specify either the integration ID or the provider name (e.g., "stripe", "slack").',
  parameters: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to test'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    environment: z.string().optional().describe('Environment slug to test (e.g., "dev", "staging", "prod"). Defaults to first available.'),
  }),
};

export const getCredentialStatusTool = {
  name: 'get_credential_status',
  description: 'Check the status of credentials for an integration across environments. Returns which environments have credentials configured and their test status.',
  parameters: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to check'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
  }),
};

export const guideCredentialSetupTool = {
  name: 'guide_credential_setup',
  description: 'Guide the user to set up API credentials for an integration. Use this when an integration needs API keys configured. Returns instructions and a link to the credential setup page.',
  parameters: z.object({
    integration_id: z.string().optional().describe('The ID of the integration'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    environment: z.string().optional().describe('Environment slug to configure (e.g., "dev", "staging", "prod")'),
  }),
};

export const verifyCredentialsAddedTool = {
  name: 'verify_credentials_added',
  description: 'Check if the user has successfully added credentials after being guided to the setup page. Use this after guiding the user to add credentials to confirm they completed the setup. Returns whether credentials are now configured and working.',
  parameters: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to verify'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    environment: z.string().optional().describe('Environment slug to check (e.g., "dev", "staging"), or omit to check all'),
  }),
};

export const updateIntegrationMetadataTool = {
  name: 'update_integration_metadata',
  description: 'Update an integration, including its display name, description, API documentation URL, base URL, capabilities, rate limits, test configuration, and auth fields. Use this to rename integrations or update their details.',
  parameters: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to update'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    display_name: z.string().optional().describe('New display name for the integration (e.g., "Production Stripe", "Marketing Slack")'),
    description: z.string().optional().describe('Description of what this integration is used for'),
    base_url: z.string().optional().describe('The base URL of the API (e.g., "https://api.stripe.com/v1")'),
    api_version: z.string().optional().describe('The API version (e.g., "2023-10-16", "v1")'),
    docs_url: z.string().optional().describe('URL to the API documentation'),
    dashboard_url: z.string().optional().describe('URL to the provider dashboard/console'),
    support_url: z.string().optional().describe('URL to the provider support page'),
    rate_limits: z.string().optional().describe('Description of rate limits (e.g., "100 requests/sec")'),
    capabilities: z.array(z.string()).optional().describe('List of capabilities (e.g., ["Payments", "Subscriptions", "Invoicing"])'),
    notes: z.string().optional().describe('Any additional notes about this integration'),
    auth_fields: z.array(z.object({
      key: z.string().describe('Field key used in code (e.g., "api_key", "token", "client_id")'),
      label: z.string().describe('Display label (e.g., "API Key", "Bot Token", "Client ID")'),
      type: z.enum(['password', 'text']).describe('Input type (password for secrets, text for IDs)'),
      required: z.boolean().describe('Whether this field is required'),
      placeholder: z.string().optional().describe('Placeholder text'),
      description: z.string().optional().describe('Help text for the field'),
    })).optional().describe('Define what credential fields are needed (e.g., for OAuth apps that need client_id + client_secret)'),
    test_config: z.object({
      endpoint: z.string().describe('URL to test credentials (e.g., "https://api.stripe.com/v1/balance")'),
      method: z.string().optional().describe('HTTP method (default: GET)'),
      auth_header: z.string().optional().describe('Authorization header format using {{key}} or {{token}} placeholder (e.g., "Bearer {{token}}")'),
      extra_headers: z.string().optional().describe('Additional headers as JSON string, e.g. {"Notion-Version":"2022-06-28"}'),
      success_path: z.string().optional().describe('JSON path to check for truthy value on success (e.g., "ok" for Slack)'),
      error_path: z.string().optional().describe('JSON path to extract error message'),
    }).optional().describe('Configuration for testing API credentials'),
  }),
};

// Testing & Deployment Tools
export const testStepTool = {
  name: 'test_step',
  description: 'Run a test/dry-run of a single step without executing the full Prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to test'),
  }),
};

export const testAllStepsTool = {
  name: 'test_all_steps',
  description: 'Run a full test of all steps in a Prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to test'),
  }),
};

export const publishProphecyTool = {
  name: 'publish_prophecy',
  description: 'Deploy/publish a Prophecy to a specific environment. Always ask for confirmation before publishing to production environments.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to publish'),
    environment: z.string().describe('The target environment slug (e.g., "dev", "staging", "prod", "prod-eu")'),
  }),
};

// Environment Management Tools
export const listEnvironmentsTool = {
  name: 'list_environments',
  description: 'List all environments in the current workspace. Workspaces can have any number of custom environments.',
  parameters: z.object({}),
};

export const createEnvironmentTool = {
  name: 'create_environment',
  description: 'Create a new environment in the workspace. Use this when the user wants to add an environment like "staging", "qa", or a custom environment.',
  parameters: z.object({
    name: z.string().describe('The name of the environment (e.g., "Staging", "QA", "EU Production")'),
    description: z.string().optional().describe('A description of this environment'),
    base_url: z.string().optional().describe('The base URL for this environment (e.g., https://api.staging.example.com)'),
    is_production: z.boolean().optional().describe('Whether this is a production environment (enables extra safety checks)'),
  }),
};

export const updateEnvironmentTool = {
  name: 'update_environment',
  description: 'Update an existing environment settings.',
  parameters: z.object({
    environment_id: z.string().describe('The ID/slug of the environment to update (e.g., "staging", "dev")'),
    name: z.string().optional().describe('New name for the environment'),
    description: z.string().optional().describe('New description'),
    base_url: z.string().optional().describe('New base URL'),
    is_production: z.boolean().optional().describe('Whether this is a production environment'),
  }),
};

export const deleteEnvironmentTool = {
  name: 'delete_environment',
  description: 'Delete an environment. Cannot delete production environments (must set isProduction to false first). Use with caution.',
  parameters: z.object({
    environment_id: z.string().describe('The ID/slug of the environment to delete'),
  }),
};

// Workspace Management Tools
export const listWorkspacesTool = {
  name: 'list_workspaces',
  description: 'List all workspaces the user has access to.',
  parameters: z.object({}),
};

export const createWorkspaceTool = {
  name: 'create_workspace',
  description: 'Create a new workspace. The user will be the owner.',
  parameters: z.object({
    name: z.string().describe('The name of the workspace'),
  }),
};

export const updateWorkspaceTool = {
  name: 'update_workspace',
  description: 'Update workspace settings. Requires owner or admin role.',
  parameters: z.object({
    workspace_id: z.string().describe('The ID of the workspace to update'),
    name: z.string().optional().describe('New name for the workspace'),
  }),
};

export const inviteWorkspaceMemberTool = {
  name: 'invite_workspace_member',
  description: 'Invite a user to a workspace. The user must have an existing account. Requires owner or admin role.',
  parameters: z.object({
    workspace_id: z.string().describe('The ID of the workspace'),
    email: z.string().describe('Email address of the user to invite'),
    role: z.enum(['admin', 'member', 'viewer']).default('member').describe('Role to assign: admin, member, or viewer'),
  }),
};

export const removeWorkspaceMemberTool = {
  name: 'remove_workspace_member',
  description: 'Remove a member from a workspace. Cannot remove the owner. Requires owner or admin role.',
  parameters: z.object({
    workspace_id: z.string().describe('The ID of the workspace'),
    user_id: z.string().describe('The ID of the user to remove'),
  }),
};

export const changeWorkspaceMemberRoleTool = {
  name: 'change_workspace_member_role',
  description: 'Change a member\'s role in a workspace. Cannot change owner role. Requires owner role to change admin roles.',
  parameters: z.object({
    workspace_id: z.string().describe('The ID of the workspace'),
    user_id: z.string().describe('The ID of the user'),
    role: z.enum(['admin', 'member', 'viewer']).describe('New role: admin, member, or viewer'),
  }),
};

// Trigger Management Tools
export const listTriggersTool = {
  name: 'list_triggers',
  description: 'List all triggers for a Prophecy. Shows scheduled, webhook, API, and event triggers across all environments.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
  }),
};

export const createTriggerTool = {
  name: 'create_trigger',
  description: `Create a new trigger for a Prophecy. Triggers define how/when a prophecy runs.

For WEBHOOK triggers: Returns a webhook URL that the user must configure in their external service (e.g., Stripe dashboard).

IMPORTANT: For webhooks, ALWAYS call this tool to get the webhook URL, then provide clear manual setup instructions to the user!`,
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    type: z.enum(['schedule', 'webhook', 'api', 'event']).describe('The trigger type'),
    environment: z.string().optional().describe('Environment slug (dev, test, prod). If omitted, defaults to "dev" environment.'),
    name: z.string().optional().describe('Optional name for the trigger'),
    is_enabled: z.boolean().optional().default(true).describe('Whether the trigger is enabled'),
    // Webhook-specific top-level params (easier for AI to use)
    provider: z.string().optional().describe('For webhooks: the external service (stripe, github, slack, etc.)'),
    events: z.array(z.string()).optional().describe('For webhooks: events to listen for (e.g., ["customer.subscription.created"])'),
    config: z.object({
      // Schedule config
      cron_expression: z.string().optional().describe('Cron expression for schedule triggers (e.g., "0 9 * * *" for daily at 9am)'),
      timezone: z.string().optional().describe('Timezone for schedule (e.g., "America/New_York")'),
      // Webhook config
      webhook_path: z.string().optional().describe('Custom webhook path (auto-generated if not provided)'),
      webhook_secret: z.string().optional().describe('Secret for webhook validation'),
      auth_type: z.enum(['none', 'hmac', 'bearer']).optional().describe('Authentication type for webhook'),
      // API config
      require_auth: z.boolean().optional().describe('Whether API calls require authentication'),
      allowed_origins: z.array(z.string()).optional().describe('CORS allowed origins'),
      // Event config
      event_source: z.string().optional().describe('Event source integration (e.g., "stripe", "github")'),
      event_types: z.array(z.string()).optional().describe('Event types to trigger on'),
    }).optional().describe('Trigger-specific configuration'),
  }),
};

export const updateTriggerTool = {
  name: 'update_trigger',
  description: 'Update an existing trigger for a Prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    trigger_id: z.string().describe('The ID of the trigger to update'),
    is_enabled: z.boolean().optional().describe('Enable or disable the trigger'),
    name: z.string().optional().describe('New name for the trigger'),
    config: z.object({
      cron_expression: z.string().optional(),
      timezone: z.string().optional(),
      webhook_path: z.string().optional(),
      require_auth: z.boolean().optional(),
      event_types: z.array(z.string()).optional(),
    }).optional().describe('Updated configuration'),
  }),
};

export const deleteTriggerTool = {
  name: 'delete_trigger',
  description: 'Delete a trigger from a Prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    trigger_id: z.string().describe('The ID of the trigger to delete'),
  }),
};

// Environment Variables Tools
export const listEnvVariablesTool = {
  name: 'list_env_variables',
  description: 'List environment variables and secrets for an environment. Secrets are masked in the response.',
  parameters: z.object({
    environment: z.string().describe('Environment slug (e.g., "dev", "test", "prod")'),
  }),
};

export const setEnvVariableTool = {
  name: 'set_env_variable',
  description: 'Set an environment variable or secret. Use is_secret=true for sensitive values like API keys.',
  parameters: z.object({
    environment: z.string().describe('Environment slug (e.g., "dev", "test", "prod")'),
    key: z.string().describe('Variable name (e.g., "API_URL", "DATABASE_HOST")'),
    value: z.string().describe('Variable value'),
    is_secret: z.boolean().optional().default(false).describe('Whether this is a secret (will be encrypted and masked)'),
  }),
};

export const deleteEnvVariableTool = {
  name: 'delete_env_variable',
  description: 'Delete an environment variable or secret.',
  parameters: z.object({
    environment: z.string().describe('Environment slug (e.g., "dev", "test", "prod")'),
    key: z.string().describe('Variable name to delete'),
  }),
};

// Run Prophecy Tool
export const runProphecyTool = {
  name: 'run_prophecy',
  description: 'Manually run a Prophecy in a specific environment. The prophecy must be deployed to that environment first. Use test_mode=true for a dry run.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to run'),
    environment: z.string().describe('Environment slug to run in (e.g., "dev", "test", "prod")'),
    test_mode: z.boolean().optional().default(false).describe('If true, runs in test mode (no side effects)'),
    input_data: z.record(z.string(), z.any()).optional().describe('Optional input data to pass to the prophecy'),
  }),
};

// Toggle Step Enabled Tool
export const toggleStepEnabledTool = {
  name: 'toggle_step_enabled',
  description: 'Enable or disable a step in a Prophecy. Disabled steps are skipped during execution.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step'),
    is_enabled: z.boolean().describe('Whether the step should be enabled'),
  }),
};

// Edit History Tool
export const getEditHistoryTool = {
  name: 'get_edit_history',
  description: 'Get the version history of a Prophecy, including all published versions and their deployment status.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
  }),
};

// Prophecy Lifecycle Tools
export const deleteProphecyTool = {
  name: 'delete_prophecy',
  description: 'Delete a Prophecy (soft delete - moves to trash). Any active triggers will be automatically disabled. The prophecy can be restored from the trash.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to delete'),
  }),
};

export const restoreProphecyTool = {
  name: 'restore_prophecy',
  description: 'Restore a deleted Prophecy from the trash. Only works on soft-deleted prophecies.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the deleted Prophecy to restore'),
  }),
};

export const listDeletedPropheciesTool = {
  name: 'list_deleted_prophecies',
  description: 'List all deleted Prophecies in the trash that can be restored.',
  parameters: z.object({}),
};

// Context Query Tools
export const listPropheciesTool = {
  name: 'list_prophecies',
  description: 'List all Prophecies in the current workspace.',
  parameters: z.object({}),
};

export const getProphecyStatusTool = {
  name: 'get_prophecy_status',
  description: 'Get the current status and details of a Prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
  }),
};

export const getStepDetailsTool = {
  name: 'get_step_details',
  description: 'Get the full details of a step including its code. Use this to inspect step code before fixing bugs or making modifications.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to get details for'),
  }),
};

export const getAvailableDataTool = {
  name: 'get_available_data',
  description: 'Show what data is available from previous steps in a prophecy.',
  parameters: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to check available data for'),
  }),
};

export const listAIModelsTool = {
  name: 'list_ai_models',
  description: 'List available AI models for a provider (OpenAI, Anthropic, Google). Use this to show users what models they can choose from before creating AI steps. Requires the provider integration to be configured with credentials.',
  parameters: z.object({
    provider: z.enum(['openai', 'anthropic', 'google']).describe('The AI provider to list models for'),
  }),
};

// Export all tools as an array for Gemini
export const agentTools = [
  createProphecyTool,
  addStepTool,
  removeStepTool,
  updateStepTool,
  reorderStepsTool,
  toggleParallelTool,
  toggleStepEnabledTool,
  deleteProphecyTool,
  restoreProphecyTool,
  listDeletedPropheciesTool,
  listIntegrationsTool,
  addIntegrationTool,
  testIntegrationTool,
  getCredentialStatusTool,
  guideCredentialSetupTool,
  verifyCredentialsAddedTool,
  updateIntegrationMetadataTool,
  testStepTool,
  testAllStepsTool,
  publishProphecyTool,
  runProphecyTool,
  listTriggersTool,
  createTriggerTool,
  updateTriggerTool,
  deleteTriggerTool,
  listEnvVariablesTool,
  setEnvVariableTool,
  deleteEnvVariableTool,
  getEditHistoryTool,
  listPropheciesTool,
  getProphecyStatusTool,
  getStepDetailsTool,
  getAvailableDataTool,
  listAIModelsTool,
  listEnvironmentsTool,
  createEnvironmentTool,
  updateEnvironmentTool,
  deleteEnvironmentTool,
  listWorkspacesTool,
  createWorkspaceTool,
  updateWorkspaceTool,
  inviteWorkspaceMemberTool,
  removeWorkspaceMemberTool,
  changeWorkspaceMemberRoleTool,
];

// Tool name to definition map
export const TOOL_DEFINITIONS: Record<string, typeof agentTools[0]> = Object.fromEntries(
  agentTools.map(tool => [tool.name, tool])
);

// Agent-specific tool sets
const AGENT_TOOLS: Record<string, string[]> = {
  router: [],
  architect: ['create_prophecy', 'add_step', 'update_step', 'delete_step', 'reorder_steps', 'toggle_step_enabled', 'toggle_parallel', 'delete_prophecy', 'restore_prophecy', 'list_deleted_prophecies', 'list_prophecies', 'get_prophecy_status', 'get_edit_history', 'list_triggers', 'create_trigger', 'update_trigger', 'delete_trigger', 'list_environments', 'create_environment', 'list_workspaces', 'create_workspace', 'add_integration', 'list_integrations', 'list_ai_models'],
  integrator: ['add_integration', 'list_integrations', 'test_integration', 'get_credential_status', 'guide_credential_setup', 'verify_credentials_added', 'update_integration_metadata', 'list_environments', 'create_environment', 'update_environment', 'list_env_variables', 'set_env_variable', 'delete_env_variable', 'list_workspaces'],
  coder: ['add_step', 'update_step', 'delete_step', 'toggle_step_enabled', 'toggle_parallel', 'test_step', 'get_prophecy_status', 'get_step_details', 'get_available_data', 'list_env_variables', 'list_ai_models', 'list_integrations'],
  reviewer: ['test_step', 'test_all_steps', 'publish_prophecy', 'run_prophecy', 'get_prophecy_status', 'get_step_details', 'get_edit_history', 'list_triggers', 'list_environments'],
  system_ops: ['list_integrations', 'add_integration', 'test_integration', 'get_credential_status', 'guide_credential_setup', 'verify_credentials_added', 'update_integration_metadata', 'add_step', 'update_step', 'delete_step', 'toggle_step_enabled', 'toggle_parallel', 'test_step', 'test_all_steps', 'run_prophecy', 'list_prophecies', 'get_prophecy_status', 'get_step_details', 'get_edit_history', 'list_triggers', 'list_environments', 'list_env_variables', 'list_workspaces', 'delete_prophecy', 'list_deleted_prophecies'],
  guide: ['create_prophecy', 'add_step', 'list_prophecies', 'list_integrations', 'add_integration', 'update_integration_metadata', 'list_environments', 'create_environment', 'list_workspaces', 'create_workspace', 'invite_workspace_member', 'get_prophecy_status', 'get_step_details', 'list_triggers', 'list_env_variables', 'get_edit_history', 'toggle_parallel', 'delete_prophecy', 'list_deleted_prophecies', 'restore_prophecy'],
  end: [],
};

/**
 * Get Gemini function declarations for a specific agent
 */
export function getToolsForAgent(agentType: string): any[] {
  const toolNames = AGENT_TOOLS[agentType] || [];
  const tools = toolNames
    .filter(name => TOOL_DEFINITIONS[name])
    .map(name => {
      const tool = TOOL_DEFINITIONS[name];
      const schema = zodToGeminiSchema(tool.parameters);
      // Log the update_integration_metadata schema for debugging
      if (name === 'update_integration_metadata') {
        console.log('[getToolsForAgent] update_integration_metadata schema:', JSON.stringify(schema, null, 2));
      }
      return {
        name: tool.name,
        description: tool.description,
        parameters: schema,
      };
    });
  return tools;
}

// Helper to convert a single Zod type to Gemini schema
function zodTypeToGemini(value: z.ZodTypeAny): any {
  // Handle optional wrapper
  if (value instanceof z.ZodOptional) {
    const inner = (value as any)._def?.innerType;
    if (inner) {
      const schema = zodTypeToGemini(inner);
      schema.description = value.description || schema.description || '';
      return schema;
    }
    return { type: 'string', description: value.description || '' };
  }
  
  // Handle default wrapper
  if (value instanceof z.ZodDefault) {
    const inner = (value as any)._def?.innerType;
    if (inner) {
      return zodTypeToGemini(inner);
    }
  }
  
  if (value instanceof z.ZodString) {
    return { type: 'string', description: value.description || '' };
  }
  
  if (value instanceof z.ZodNumber) {
    return { type: 'number', description: value.description || '' };
  }
  
  if (value instanceof z.ZodBoolean) {
    return { type: 'boolean', description: value.description || '' };
  }
  
  if (value instanceof z.ZodArray) {
    const elementType = (value as any)._def?.type;
    return { 
      type: 'array', 
      items: elementType ? zodTypeToGemini(elementType) : { type: 'string' },
      description: value.description || '' 
    };
  }
  
  if (value instanceof z.ZodEnum) {
    return { 
      type: 'string', 
      enum: value.options,
      description: value.description || '' 
    };
  }
  
  if (value instanceof z.ZodObject) {
    // Recursively handle nested objects
    return zodToGeminiSchema(value);
  }
  
  if (value instanceof z.ZodRecord) {
    // Gemini doesn't support additionalProperties, just use object type
    return { 
      type: 'object', 
      description: value.description || '' 
    };
  }
  
  // Default fallback
  return { type: 'string', description: (value as any).description || '' };
}

// Convert Zod schemas to Gemini function calling format
export function zodToGeminiSchema(zodSchema: z.ZodTypeAny): any {
  // This is a simplified converter - Gemini expects JSON Schema format
  
  if (zodSchema instanceof z.ZodObject) {
    const shape = zodSchema.shape;
    const properties: Record<string, any> = {};
    const required: string[] = [];

    for (const [key, value] of Object.entries(shape)) {
      properties[key] = zodTypeToGemini(value as z.ZodTypeAny);

      if (!(value instanceof z.ZodOptional)) {
        required.push(key);
      }
    }

    return {
      type: 'object',
      properties,
      required,
    };
  }

  return { type: 'string' };
}

// Convert tools to Gemini function calling format
// Gemini expects tools wrapped in functionDeclarations
export function getGeminiTools() {
  return [
    {
      functionDeclarations: agentTools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: zodToGeminiSchema(tool.parameters),
      })),
    },
  ];
}


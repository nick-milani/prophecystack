/**
 * MCP Server for prophecystack Custom Tools
 * Exposes prophecy management, integration, and testing tools to Claude SDK agents
 */

import { z } from 'zod';

/**
 * Tool definition for MCP server
 */
export interface MCPTool {
  name: string;
  description: string;
  inputSchema: z.ZodTypeAny;
}

// ============================================
// PROPHECY MANAGEMENT TOOLS
// ============================================

export const createProphecyTool: MCPTool = {
  name: 'create_prophecy',
  description: 'Create a new Prophecy (workflow). Use this when the user wants to start building a new prophecy.',
  inputSchema: z.object({
    name: z.string().describe('The name of the Prophecy'),
    description: z.string().describe('A brief description of what this Prophecy does'),
    outputStyle: z.enum(['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary']).optional().describe('How to display results on mobile: text (default), carousel (swipeable cards), list (bulleted items), cards (stacked vertical), grid (horizontal cards 2-3 per row), stats (big numbers), summary (headline + key points)'),
  }),
};

export const addStepTool: MCPTool = {
  name: 'add_step',
  description: 'Add a new step to a Prophecy. Use this when the user wants to add a step to their prophecy. ALWAYS include a description.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to add the step to'),
    name: z.string().describe('The name/title of the step'),
    description: z.string().describe('A description of what this step does (1-2 sentences, ALWAYS provide this)'),
    code: z.string().optional().describe('The code to execute in this step (JavaScript, TypeScript, or Python). For computer-use steps, this is the instruction text (natural language).'),
    language: z.enum(['javascript', 'typescript', 'python', 'computer-use']).default('javascript').describe('The programming language (use "computer-use" for AI-powered browser automation)'),
    order: z.number().optional().describe('The position in the prophecy (0-based index). If not provided, appends to end.'),
  }),
};

export const updateStepTool: MCPTool = {
  name: 'update_step',
  description: 'Update an existing step in a Prophecy. Use this to modify step code, name, or other properties. ALWAYS include a description when updating code.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to update'),
    name: z.string().optional().describe('New name for the step'),
    description: z.string().optional().describe('New description explaining what this step does (ALWAYS provide when updating code)'),
    code: z.string().optional().describe('New code for the step'),
    language: z.enum(['javascript', 'typescript', 'python', 'computer-use']).optional().describe('Programming language (use "computer-use" for AI-powered browser automation)'),
  }),
};

export const deleteStepTool: MCPTool = {
  name: 'delete_step',
  description: 'Remove a step from a Prophecy permanently.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to remove'),
  }),
};

export const reorderStepsTool: MCPTool = {
  name: 'reorder_steps',
  description: 'Change the order of steps in a Prophecy.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_ids: z.array(z.string()).describe('Array of step IDs in the new order'),
  }),
};

// ============================================
// INTEGRATION MANAGEMENT TOOLS
// ============================================

export const listIntegrationsTool: MCPTool = {
  name: 'list_integrations',
  description: 'List all connected integrations/APIs for the current workspace.',
  inputSchema: z.object({}),
};

export const addIntegrationTool: MCPTool = {
  name: 'add_integration',
  description: 'Start the OAuth flow to connect a new integration (e.g., Stripe, Notion, Slack).',
  inputSchema: z.object({
    provider: z.string().describe('The integration provider name (e.g., "stripe", "notion", "slack")'),
    environment: z.string().optional().describe('Environment slug to connect to (e.g., "dev", "staging", "prod-eu"). Defaults to first available.'),
  }),
};

export const testIntegrationTool: MCPTool = {
  name: 'test_integration',
  description: 'Test if an integration connection is working properly. You can specify either the integration ID or the provider name (e.g., "stripe", "slack").',
  inputSchema: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to test'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    environment: z.string().optional().describe('Environment slug to test (e.g., "dev", "staging", "prod"). Defaults to first available.'),
  }),
};

export const getCredentialStatusTool: MCPTool = {
  name: 'get_credential_status',
  description: 'Check the status of credentials for an integration across environments. Returns which environments have credentials configured and their test status.',
  inputSchema: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to check'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
  }),
};

export const guideCredentialSetupTool: MCPTool = {
  name: 'guide_credential_setup',
  description: 'Guide the user to set up API credentials for an integration. Use this when an integration needs API keys configured. Returns instructions and a link to the credential setup page.',
  inputSchema: z.object({
    integration_id: z.string().optional().describe('The ID of the integration'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    environment: z.string().optional().describe('Environment slug to configure (e.g., "dev", "staging", "prod")'),
  }),
};

export const verifyCredentialsAddedTool: MCPTool = {
  name: 'verify_credentials_added',
  description: 'Check if the user has successfully added credentials after being guided to the setup page. Use this after guiding the user to add credentials to confirm they completed the setup. Returns whether credentials are now configured and working.',
  inputSchema: z.object({
    integration_id: z.string().optional().describe('The ID of the integration to verify'),
    provider: z.string().optional().describe('The provider name (e.g., "stripe", "slack") - will find the integration automatically'),
    environment: z.string().optional().describe('Environment slug to check (e.g., "dev", "staging"), or omit to check all'),
  }),
};

export const updateIntegrationMetadataTool: MCPTool = {
  name: 'update_integration_metadata',
  description: 'Update an integration, including its display name, description, API documentation URL, base URL, capabilities, rate limits, test configuration, and auth fields. Use this to rename integrations or update their details.',
  inputSchema: z.object({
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

// ============================================
// TESTING & DEPLOYMENT TOOLS
// ============================================

export const testStepTool: MCPTool = {
  name: 'test_step',
  description: 'Run a test/dry-run of a single step without executing the full Prophecy.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to test'),
  }),
};

export const testAllStepsTool: MCPTool = {
  name: 'test_all_steps',
  description: 'Run a full test of all steps in a Prophecy.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to test'),
  }),
};

export const publishProphecyTool: MCPTool = {
  name: 'publish_prophecy',
  description: 'Deploy/publish a Prophecy to a specific environment. Always ask for confirmation before publishing to production environments.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to publish'),
    environment: z.string().describe('The target environment slug (e.g., "dev", "staging", "prod", "prod-eu")'),
  }),
};

// ============================================
// CONTEXT QUERY TOOLS
// ============================================

export const listPropheciesTool: MCPTool = {
  name: 'list_prophecies',
  description: 'List all Prophecies in the current workspace.',
  inputSchema: z.object({}),
};

export const getProphecyStatusTool: MCPTool = {
  name: 'get_prophecy_status',
  description: 'Get the current status and details of a Prophecy, including all steps.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
  }),
};

export const getAvailableDataTool: MCPTool = {
  name: 'get_available_data',
  description: 'Show what data is available from previous steps in a prophecy.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    step_id: z.string().describe('The ID of the step to check available data for'),
  }),
};

export const listAIModelsTool: MCPTool = {
  name: 'list_ai_models',
  description: 'List available AI models for a provider (OpenAI, Anthropic, Google). Use this to show users what models they can choose from before creating AI steps.',
  inputSchema: z.object({
    provider: z.enum(['openai', 'anthropic', 'google']).describe('The AI provider to list models for'),
  }),
};

// ============================================
// TRIGGER MANAGEMENT TOOLS
// ============================================

export const listTriggersTool: MCPTool = {
  name: 'list_triggers',
  description: 'List all triggers for a Prophecy. Shows scheduled, webhook, API, and event triggers across all environments.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
  }),
};

export const createTriggerTool: MCPTool = {
  name: 'create_trigger',
  description: `Create a new trigger for a Prophecy. Triggers define how/when a prophecy runs.

For WEBHOOK triggers: Returns a webhook URL that the user must configure in their external service (e.g., Stripe dashboard).

IMPORTANT: For webhooks, ALWAYS call this tool to get the webhook URL, then provide clear manual setup instructions to the user!`,
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    type: z.enum(['schedule', 'webhook', 'api', 'event']).describe('The trigger type'),
    environment: z.string().optional().describe('Environment slug (dev, test, prod). If omitted, defaults to "dev" environment.'),
    name: z.string().optional().describe('Optional name for the trigger'),
    is_enabled: z.boolean().optional().default(true).describe('Whether the trigger is enabled'),
    // Webhook-specific top-level params (easier for AI to use)
    provider: z.string().optional().describe('For webhooks: the external service (stripe, github, slack, etc.)'),
    events: z.array(z.string()).optional().describe('For webhooks: events to listen for (e.g., ["customer.subscription.created"])'),
    config: z.object({
      // Schedule config (camelCase to match tool executor)
      cronExpression: z.string().optional().describe('Cron expression for schedule triggers (e.g., "0 9 * * *" for daily at 9am)'),
      timezone: z.string().optional().describe('Timezone for schedule (e.g., "America/New_York")'),
      intervalMinutes: z.number().optional().describe('Interval in minutes for simple recurring triggers (min 5)'),
      // Webhook config (camelCase to match tool executor)
      webhookPath: z.string().optional().describe('Custom webhook path (auto-generated if not provided)'),
      webhookSecret: z.string().optional().describe('Secret for webhook validation'),
      authType: z.enum(['none', 'hmac', 'bearer']).optional().describe('Authentication type for webhook'),
      // API config
      requireAuth: z.boolean().optional().describe('Whether API calls require authentication'),
      allowedOrigins: z.array(z.string()).optional().describe('CORS allowed origins'),
      // Event config (camelCase to match tool executor)
      eventSource: z.string().optional().describe('Event source integration (e.g., "stripe", "github")'),
      eventTypes: z.array(z.string()).optional().describe('Event types to trigger on'),
    }).optional().describe('Trigger-specific configuration'),
  }),
};

export const updateTriggerTool: MCPTool = {
  name: 'update_trigger',
  description: 'Update an existing trigger for a Prophecy.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    trigger_id: z.string().describe('The ID of the trigger to update'),
    is_enabled: z.boolean().optional().describe('Enable or disable the trigger'),
    name: z.string().optional().describe('New name for the trigger'),
    config: z.object({
      cronExpression: z.string().optional(),
      timezone: z.string().optional(),
      intervalMinutes: z.number().optional(),
      webhookPath: z.string().optional(),
      requireAuth: z.boolean().optional(),
      eventTypes: z.array(z.string()).optional(),
    }).optional().describe('Updated configuration'),
  }),
};

export const deleteTriggerTool: MCPTool = {
  name: 'delete_trigger',
  description: 'Delete a trigger from a Prophecy.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    trigger_id: z.string().describe('The ID of the trigger to delete'),
  }),
};

// ============================================
// OUTPUT STYLE ANALYSIS TOOLS
// ============================================

export const suggestOutputStyleTool: MCPTool = {
  name: 'suggest_output_style',
  description: `Analyze available fields from a prophecy run and suggest the best output style with auto-generated field mappings.

Use this AFTER creating a prophecy and running a test to:
1. Automatically detect the best output style (text, carousel, list, cards, grid, stats, summary)
2. Generate intelligent field mappings based on the data structure
3. Apply the suggested mapping to improve how results are displayed

The tool analyzes the actual data returned by the prophecy and matches it to the most appropriate visual style.`,
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy to analyze'),
    apply_suggestion: z.boolean().optional().default(true).describe('Whether to automatically apply the suggested style and mapping'),
  }),
};

export const updateOutputMappingTool: MCPTool = {
  name: 'update_output_mapping',
  description: 'Update the output style and field mappings for a prophecy. Use this to customize how prophecy results are displayed.',
  inputSchema: z.object({
    prophecy_id: z.string().describe('The ID of the Prophecy'),
    output_style: z.enum(['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary']).optional().describe('The output style to use'),
    mapping: z.any().optional().describe('The complete OutputMapping object with field mappings'),
  }),
};

// ============================================
// FEEDBACK & FEATURE REQUEST TOOLS
// ============================================

export const createBugTool: MCPTool = {
  name: 'create_bug',
  description: `Create a bug report or feature request. Use this when:
- The user requests functionality that doesn't exist yet
- You encounter a technical limitation that should be addressed
- The user explicitly wants to submit feedback

For FEATURE REQUESTS:
- Title should start with "[Feature Request]"
- Set priority to "medium"
- Set autoFix to false

Do NOT use this for:
- Things the user could do themselves in the app
- Missing credentials or integrations (guide them to add it instead)
- Things you have tools for but just haven't tried yet`,
  inputSchema: z.object({
    title: z.string().describe('Short title for the bug/feature (prefix with "[Feature Request]" for feature requests)'),
    description: z.string().describe('Detailed description of the issue or requested feature'),
    priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium').describe('Priority level'),
    autoFix: z.boolean().default(false).describe('Whether this should be auto-fixed (usually false for feature requests)'),
  }),
};

// ============================================
// TOOL REGISTRY
// ============================================

export const PRPHT_TOOLS: MCPTool[] = [
  // Prophecy Management
  createProphecyTool,
  addStepTool,
  updateStepTool,
  deleteStepTool,
  reorderStepsTool,

  // Integration Management
  listIntegrationsTool,
  addIntegrationTool,
  testIntegrationTool,
  getCredentialStatusTool,
  guideCredentialSetupTool,
  verifyCredentialsAddedTool,
  updateIntegrationMetadataTool,

  // Trigger Management
  listTriggersTool,
  createTriggerTool,
  updateTriggerTool,
  deleteTriggerTool,

  // Testing & Deployment
  testStepTool,
  testAllStepsTool,
  publishProphecyTool,

  // Context Query
  listPropheciesTool,
  getProphecyStatusTool,
  getAvailableDataTool,
  listAIModelsTool,

  // Output Style Analysis
  suggestOutputStyleTool,
  updateOutputMappingTool,

  // Feedback & Feature Requests
  createBugTool,
];

/**
 * Get tool definition by name
 */
export function getToolByName(name: string): MCPTool | undefined {
  return PRPHT_TOOLS.find(tool => tool.name === name);
}

/**
 * Get all tool names
 */
export function getAllToolNames(): string[] {
  return PRPHT_TOOLS.map(tool => tool.name);
}

/**
 * Convert Zod schema to JSON Schema for MCP
 */
export function zodToJsonSchema(schema: z.ZodTypeAny): any {
  // This is a simplified converter for MCP compatibility
  // Full implementation would handle all Zod types

  if (schema instanceof z.ZodObject) {
    const shape = schema.shape;
    const properties: Record<string, any> = {};
    const required: string[] = [];

    for (const [key, value] of Object.entries(shape)) {
      properties[key] = zodTypeToJsonSchema(value as z.ZodTypeAny);

      if (!(value instanceof z.ZodOptional)) {
        required.push(key);
      }
    }

    return {
      type: 'object',
      properties,
      required: required.length > 0 ? required : undefined,
    };
  }

  return zodTypeToJsonSchema(schema);
}

function zodTypeToJsonSchema(value: z.ZodTypeAny): any {
  // Handle optional wrapper
  if (value instanceof z.ZodOptional) {
    const inner = (value as any)._def?.innerType;
    if (inner) {
      return zodTypeToJsonSchema(inner);
    }
    return { type: 'string' };
  }

  // Handle default wrapper
  if (value instanceof z.ZodDefault) {
    const inner = (value as any)._def?.innerType;
    if (inner) {
      const schema = zodTypeToJsonSchema(inner);
      const defaultValue = (value as any)._def.defaultValue;
      schema.default = typeof defaultValue === 'function' ? defaultValue() : defaultValue;
      return schema;
    }
  }

  if (value instanceof z.ZodString) {
    const desc = (value as any).description;
    return { type: 'string', description: desc };
  }

  if (value instanceof z.ZodNumber) {
    const desc = (value as any).description;
    return { type: 'number', description: desc };
  }

  if (value instanceof z.ZodBoolean) {
    const desc = (value as any).description;
    return { type: 'boolean', description: desc };
  }

  if (value instanceof z.ZodArray) {
    const elementType = (value as any)._def?.type;
    const desc = (value as any).description;
    return {
      type: 'array',
      items: elementType ? zodTypeToJsonSchema(elementType) : { type: 'string' },
      description: desc
    };
  }

  if (value instanceof z.ZodEnum) {
    const desc = (value as any).description;
    return {
      type: 'string',
      enum: (value as any)._def.values,
      description: desc
    };
  }

  if (value instanceof z.ZodObject) {
    return zodToJsonSchema(value);
  }

  // Default fallback
  return { type: 'string' };
}

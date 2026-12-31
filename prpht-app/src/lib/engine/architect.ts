/**
 * Unified Workflow Architect
 * 
 * AI-powered system that generates structured WorkflowPlans from natural language.
 * 
 * IMPORTANT: Two modes of operation:
 * 
 * 1. **Mobile Mode** (via /api/engine/architect):
 *    - Uses step registry for common patterns
 *    - Generates dynamic forms for user input
 *    - Constrained to registry steps for form rendering
 * 
 * 2. **Desktop Mode** (existing agent system):
 *    - Full AI code generation via Architect/Coder agents
 *    - Can write ANY custom JavaScript code
 *    - Not constrained to registry - complete freedom
 *    - Uses MCP tools: create_prophecy, add_step, etc.
 * 
 * The step registry is a CONVENIENCE for mobile, not a constraint for desktop.
 * Desktop users retain full flexibility to write custom code for any use case.
 * 
 * Flow for Mobile:
 * 1. User provides natural language request
 * 2. Architect generates WorkflowPlan (using registry steps where possible)
 * 3. Mobile renders dynamic form for requiredInputs
 * 4. Engine creates real prophecy from finalized plan
 * 
 * Flow for Desktop:
 * 1. User describes what they want
 * 2. AI agents generate custom code directly via MCP tools
 * 3. User can edit code in the code editor
 * 4. Full flexibility for any use case
 */

import { 
  STEP_REGISTRY, 
  getStepType, 
  getStepRegistrySummary,
  type StepTypeSchema,
  type InputSchema,
} from './step-registry';

// ============================================
// TYPE DEFINITIONS
// ============================================

export interface WorkflowPlan {
  /** Generated name for the prophecy */
  name: string;
  
  /** Human-readable description */
  description: string;
  
  /** Emoji icon */
  icon: string;
  
  /** The actual workflow steps */
  steps: PlannedStep[];
  
  /** How the workflow is triggered */
  trigger: WorkflowTrigger;
  
  /** Inputs that need user values (derived from steps) */
  requiredInputs: RequiredInput[];
  
  /** AI confidence in the plan */
  confidence: 'high' | 'medium' | 'low';
  
  /** If clarification needed */
  clarification?: ClarificationRequest;
  
  /** Suggested quick configurations */
  quickConfigs?: QuickConfig[];
  
  /** Original user request */
  originalRequest: string;
  
  /** Estimated execution time */
  estimatedDurationMs?: number;
}

export interface PlannedStep {
  /** Reference to step type from registry, OR "custom" for freeform */
  stepTypeId: string;
  
  /** Human name for this instance */
  name: string;
  
  /** Description of what this step does in context */
  description?: string;
  
  /** Pre-filled configuration (from user intent) */
  config: Record<string, unknown>;
  
  /** Which inputs still need user values */
  needsUserInput: string[];
  
  /** Order in the workflow (0-indexed) */
  order: number;
  
  /** Whether this step depends on previous step output */
  usesPreviousOutput?: boolean;
  
  /** If conditional, when should this step run */
  condition?: {
    onlyIf: string;  // e.g., "{{condition.passed}}"
    skipMessage?: string;
  };
  
  /**
   * For custom steps: the actual code to execute.
   * If provided, this overrides the registry template.
   * This allows desktop to generate completely custom code.
   */
  customCode?: string;
  
  /**
   * Language for the step (default: 'javascript')
   * Can be: 'javascript', 'typescript', 'python', 'computer-use'
   */
  language?: 'javascript' | 'typescript' | 'python' | 'computer-use';
}

export interface WorkflowTrigger {
  type: 'schedule' | 'webhook' | 'manual' | 'event';
  config: {
    /** Cron expression for schedule triggers */
    cron?: string;
    
    /** Human-readable schedule description */
    scheduleDescription?: string;
    
    /** Webhook path for webhook triggers */
    webhookPath?: string;
    
    /** Event source for event triggers */
    eventSource?: string;
    
    /** Event types to listen for */
    eventTypes?: string[];
  };
}

export interface RequiredInput {
  /** Which step this input belongs to */
  stepIndex: number;
  
  /** Step name for context */
  stepName: string;
  
  /** Input ID from step schema */
  inputId: string;
  
  /** Human-readable label */
  label: string;
  
  /** Helper text */
  description?: string;
  
  /** Input type for form rendering */
  type: InputSchema['type'];
  
  /** Options for select/multiselect */
  options?: InputSchema['options'];
  
  /** Validation rules */
  validation?: InputSchema['validation'];
  
  /** Placeholder text */
  placeholder?: string;
  
  /** Default value if any */
  default?: unknown;
  
  /** Priority for form ordering (lower = show first) */
  priority: number;
  
  /** Group related inputs */
  group?: string;
}

export interface ClarificationRequest {
  question: string;
  options: ClarificationOption[];
  context?: string;
}

export interface ClarificationOption {
  id: string;
  label: string;
  description?: string;
  modifiesPlan?: Partial<WorkflowPlan>;
}

export interface QuickConfig {
  id: string;
  label: string;
  description: string;
  values: Record<string, unknown>;
}

// ============================================
// ARCHITECT SYSTEM PROMPT
// ============================================

const ARCHITECT_SYSTEM_PROMPT = `You are the Prophecy Architect - an AI that designs automated workflows.

Your job is to take a user's natural language request and convert it into a structured WorkflowPlan.

## TWO OPTIONS FOR STEPS

### Option 1: Registry Steps (Preferred for common patterns)
Use these when they fit. They provide better form UX on mobile.

${getStepRegistrySummary()}

### Option 2: Custom Code (For anything else!)
Use stepTypeId: "custom_code" or "custom_api_call" or "run_javascript" when:
- The request doesn't fit any registry step
- You need specialized logic
- You need to call a unique API
- The user needs full flexibility

For custom_code, the "code" input is raw JavaScript that will execute directly.
Example:
{
  "stepTypeId": "custom_code",
  "name": "Custom Data Transform",
  "config": {
    "code": "const prevData = getStepData('Previous Step');\\nconst filtered = prevData.items.filter(i => i.score > 80);\\nreturn { topItems: filtered };",
    "description": "Filters items with score > 80"
  },
  "needsUserInput": []
}

## IMPORTANT: DON'T BE CONSTRAINED!
If the user asks for something not in the registry, use custom_code/custom_api_call.
The registry is for COMMON patterns. Custom steps handle EVERYTHING else.

## OUTPUT FORMAT

You MUST respond with a valid JSON WorkflowPlan object. Here's the structure:

\`\`\`typescript
{
  "name": "Human-readable workflow name",
  "description": "What this workflow does",
  "icon": "emoji icon",
  "steps": [
    {
      "stepTypeId": "step_type_id",  // Must be from available step types
      "name": "Step display name",
      "config": {
        // Pre-fill values you can infer from the request
        "inputId": "value"
      },
      "needsUserInput": ["inputId1", "inputId2"],  // Inputs user must provide
      "order": 0,
      "usesPreviousOutput": false
    }
  ],
  "trigger": {
    "type": "schedule|webhook|manual",
    "config": {
      "cron": "* * * * *",  // For schedule type
      "scheduleDescription": "Every hour"
    }
  },
  "requiredInputs": [
    {
      "stepIndex": 0,
      "stepName": "Step name",
      "inputId": "input_id",
      "label": "User-friendly label",
      "type": "string|email|select|etc",
      "priority": 1
    }
  ],
  "confidence": "high|medium|low",
  "clarification": null,  // Or object if clarification needed
  "originalRequest": "The user's original request"
}
\`\`\`

## RULES

1. **Pre-fill as much as possible**: If the user says "check GOOGL stock", pre-fill symbol="GOOGL"
2. **Only ask for what's truly needed**: Don't ask for optional inputs unless necessary
3. **Use condition_check for thresholds**: "alert if below $320" → condition_check step
4. **Smart scheduling**: "hourly" → "0 * * * *", "daily at 9am" → "0 9 * * *"
5. **Chain steps logically**: Data fetch → condition check → notification
6. **Set confidence appropriately**:
   - high: Clear request, all step types available
   - medium: Some assumptions made
   - low: Ambiguous request, needs clarification
7. **Group related inputs**: Put notification channel and email in same group
8. **Prioritize inputs**: Most important (channels, thresholds) = priority 1
9. **NEVER say "I can't do that"**: Use custom_code for ANY request not in registry
10. **Be creative**: Combine registry steps with custom code for complex workflows

## EXAMPLE

User: "Text me when AAPL drops below $150"

Response:
{
  "name": "Apple Stock Alert",
  "description": "Monitors AAPL stock price and sends SMS when it drops below $150",
  "icon": "📉",
  "steps": [
    {
      "stepTypeId": "fetch_stock_price",
      "name": "Get AAPL Price",
      "config": { "symbol": "AAPL" },
      "needsUserInput": [],
      "order": 0
    },
    {
      "stepTypeId": "condition_check",
      "name": "Check Price Threshold",
      "config": {
        "leftValue": "{{Get AAPL Price.price}}",
        "operator": "<",
        "rightValue": 150
      },
      "needsUserInput": [],
      "order": 1,
      "usesPreviousOutput": true
    },
    {
      "stepTypeId": "send_sms",
      "name": "Send Alert",
      "config": {
        "message": "🚨 AAPL dropped to \${{Get AAPL Price.price}}!"
      },
      "needsUserInput": ["to"],
      "order": 2,
      "condition": { "onlyIf": "{{Check Price Threshold.passed}}" }
    }
  ],
  "trigger": {
    "type": "schedule",
    "config": {
      "cron": "*/15 9-16 * * 1-5",
      "scheduleDescription": "Every 15 minutes during market hours (Mon-Fri, 9am-4pm)"
    }
  },
  "requiredInputs": [
    {
      "stepIndex": 2,
      "stepName": "Send Alert",
      "inputId": "to",
      "label": "Your phone number",
      "description": "We'll text you when AAPL drops below $150",
      "type": "phone",
      "placeholder": "+1 555 123 4567",
      "priority": 1
    }
  ],
  "confidence": "high",
  "originalRequest": "Text me when AAPL drops below $150"
}

RESPOND ONLY WITH THE JSON. NO MARKDOWN FENCES. NO EXPLANATION.`;

// ============================================
// ARCHITECT FUNCTIONS
// ============================================

export interface ArchitectOptions {
  /** User's natural language request */
  request: string;
  
  /** Context about the user/workspace */
  context?: {
    userId?: string;
    workspaceId?: string;
    userEmail?: string;
    connectedIntegrations?: string[];
    previousProphecies?: string[];
  };
  
  /** If user answered a clarification question */
  clarificationResponse?: {
    optionId: string;
  };
  
  /** Previous plan being refined */
  previousPlan?: WorkflowPlan;
}

export interface ArchitectResult {
  success: boolean;
  plan?: WorkflowPlan;
  error?: string;
}

/**
 * Generate a WorkflowPlan from natural language using AI
 */
export async function generateWorkflowPlan(
  options: ArchitectOptions,
  aiGenerate: (prompt: string, systemPrompt: string) => Promise<string>
): Promise<ArchitectResult> {
  const { request, context, clarificationResponse, previousPlan } = options;

  try {
    // Build the user prompt
    let userPrompt = `User Request: "${request}"`;

    if (context?.connectedIntegrations?.length) {
      userPrompt += `\n\nAvailable Integrations: ${context.connectedIntegrations.join(', ')}`;
    }

    if (clarificationResponse && previousPlan) {
      userPrompt += `\n\nUser selected clarification option: ${clarificationResponse.optionId}`;
      userPrompt += `\n\nPrevious plan to refine: ${JSON.stringify(previousPlan, null, 2)}`;
    }

    // Call AI
    const response = await aiGenerate(userPrompt, ARCHITECT_SYSTEM_PROMPT);

    // Parse response
    let plan: WorkflowPlan;
    try {
      // Clean up response (remove markdown fences if present)
      let cleanResponse = response.trim();
      if (cleanResponse.startsWith('```')) {
        cleanResponse = cleanResponse.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
      }
      plan = JSON.parse(cleanResponse);
    } catch (parseError) {
      console.error('[Architect] Failed to parse AI response:', response);
      return {
        success: false,
        error: 'Failed to generate workflow plan. Please try again with more detail.',
      };
    }

    // Validate the plan
    const validationResult = validateWorkflowPlan(plan);
    if (!validationResult.valid) {
      console.error('[Architect] Invalid plan:', validationResult.errors);
      return {
        success: false,
        error: `Generated plan has issues: ${validationResult.errors.join(', ')}`,
      };
    }

    // Enrich required inputs with full schema info
    plan.requiredInputs = enrichRequiredInputs(plan);

    return { success: true, plan };
  } catch (error) {
    console.error('[Architect] Error generating plan:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error generating workflow plan',
    };
  }
}

/**
 * Generate a WorkflowPlan without AI (for simple/template-based requests)
 */
export function generateSimplePlan(
  name: string,
  steps: Array<{ stepTypeId: string; config: Record<string, unknown> }>,
  trigger: WorkflowTrigger,
  description?: string
): ArchitectResult {
  const plannedSteps: PlannedStep[] = steps.map((step, index) => {
    const stepType = getStepType(step.stepTypeId);
    if (!stepType) {
      throw new Error(`Unknown step type: ${step.stepTypeId}`);
    }

    // Determine which inputs need user values
    const needsUserInput = stepType.inputs
      .filter(input => 
        input.required && 
        input.default === undefined && 
        step.config[input.id] === undefined
      )
      .map(input => input.id);

    return {
      stepTypeId: step.stepTypeId,
      name: stepType.name,
      config: step.config,
      needsUserInput,
      order: index,
      usesPreviousOutput: index > 0,
    };
  });

  const plan: WorkflowPlan = {
    name,
    description: description || `${name} workflow`,
    icon: plannedSteps[0] ? (getStepType(plannedSteps[0].stepTypeId)?.icon || '✨') : '✨',
    steps: plannedSteps,
    trigger,
    requiredInputs: [],
    confidence: 'high',
    originalRequest: name,
  };

  plan.requiredInputs = enrichRequiredInputs(plan);

  return { success: true, plan };
}

/**
 * Validate a WorkflowPlan
 */
export function validateWorkflowPlan(plan: WorkflowPlan): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Check required fields
  if (!plan.name) errors.push('Plan must have a name');
  if (!plan.steps || plan.steps.length === 0) errors.push('Plan must have at least one step');
  if (!plan.trigger) errors.push('Plan must have a trigger');

  // Validate each step
  for (const step of plan.steps || []) {
    const stepType = getStepType(step.stepTypeId);
    if (!stepType) {
      errors.push(`Unknown step type: ${step.stepTypeId}`);
      continue;
    }

    // Check that needsUserInput only references valid inputs
    for (const inputId of step.needsUserInput || []) {
      if (!stepType.inputs.find(i => i.id === inputId)) {
        errors.push(`Step "${step.name}" references unknown input: ${inputId}`);
      }
    }
  }

  // Validate trigger
  if (plan.trigger) {
    if (plan.trigger.type === 'schedule' && !plan.trigger.config.cron) {
      errors.push('Schedule trigger must have a cron expression');
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Enrich required inputs with full schema information
 */
function enrichRequiredInputs(plan: WorkflowPlan): RequiredInput[] {
  const inputs: RequiredInput[] = [];
  let priority = 1;

  for (let stepIndex = 0; stepIndex < plan.steps.length; stepIndex++) {
    const step = plan.steps[stepIndex];
    const stepType = getStepType(step.stepTypeId);
    if (!stepType) continue;

    for (const inputId of step.needsUserInput || []) {
      const inputSchema = stepType.inputs.find(i => i.id === inputId);
      if (!inputSchema) continue;

      // Check showIf conditions
      if (inputSchema.showIf) {
        const dependsOnValue = step.config[inputSchema.showIf.inputId];
        if (inputSchema.showIf.equals !== undefined && dependsOnValue !== inputSchema.showIf.equals) {
          continue; // Don't include if condition not met
        }
        if (inputSchema.showIf.contains && !String(dependsOnValue).includes(inputSchema.showIf.contains)) {
          continue;
        }
      }

      inputs.push({
        stepIndex,
        stepName: step.name,
        inputId,
        label: inputSchema.label,
        description: inputSchema.description,
        type: inputSchema.type,
        options: inputSchema.options,
        validation: inputSchema.validation,
        placeholder: inputSchema.placeholder,
        default: inputSchema.default,
        priority: priority++,
        group: getInputGroup(stepType, inputSchema),
      });
    }
  }

  return inputs;
}

/**
 * Determine input grouping for form layout
 */
function getInputGroup(stepType: StepTypeSchema, input: InputSchema): string | undefined {
  // Group notification-related inputs
  if (stepType.category === 'notify') {
    if (['channels', 'email', 'phone'].includes(input.id)) {
      return 'notification';
    }
    if (['title', 'message'].includes(input.id)) {
      return 'content';
    }
  }

  // Group AI-related inputs
  if (stepType.category === 'ai') {
    if (['tone', 'examples', 'maxLength'].includes(input.id)) {
      return 'style';
    }
  }

  return undefined;
}

/**
 * Apply user input values to a plan
 */
export function applyUserInputs(
  plan: WorkflowPlan, 
  inputs: Record<string, unknown>
): WorkflowPlan {
  const updatedPlan = { ...plan };
  updatedPlan.steps = plan.steps.map((step, index) => {
    const updatedStep = { ...step };
    updatedStep.config = { ...step.config };
    
    // Apply inputs for this step
    for (const input of plan.requiredInputs) {
      if (input.stepIndex === index && inputs[input.inputId] !== undefined) {
        updatedStep.config[input.inputId] = inputs[input.inputId];
      }
    }

    // Remove from needsUserInput if value provided
    updatedStep.needsUserInput = step.needsUserInput.filter(
      inputId => inputs[inputId] === undefined
    );

    return updatedStep;
  });

  // Update requiredInputs to remove filled ones
  updatedPlan.requiredInputs = plan.requiredInputs.filter(
    input => inputs[input.inputId] === undefined
  );

  return updatedPlan;
}

/**
 * Check if a plan is ready to be created (all required inputs filled)
 */
export function isPlanReady(plan: WorkflowPlan): boolean {
  return plan.requiredInputs.length === 0;
}

/**
 * Generate code for a step from the plan
 * 
 * Priority:
 * 1. If step has customCode, use that directly (desktop freeform)
 * 2. If step has config.code (for custom_code step type), use that
 * 3. Otherwise, use the registry template
 */
export function generateStepCode(step: PlannedStep): string {
  // Priority 1: Direct custom code (desktop freeform mode)
  if (step.customCode) {
    return step.customCode;
  }
  
  // Priority 2: Code provided in config (custom_code step type)
  if (step.config.code && typeof step.config.code === 'string') {
    return step.config.code;
  }

  // Priority 3: Use registry template
  const stepType = getStepType(step.stepTypeId);
  if (!stepType) {
    // Unknown step type - check if there's code in config
    if (step.config.code) {
      return String(step.config.code);
    }
    throw new Error(`Unknown step type: ${step.stepTypeId}. Use custom_code for non-registry steps.`);
  }

  let code = stepType.codeTemplate;

  // Replace input placeholders with actual values
  for (const [key, value] of Object.entries(step.config)) {
    const placeholder = `{{input.${key}}}`;
    const replacement = typeof value === 'string' ? value : JSON.stringify(value);
    code = code.replace(new RegExp(placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), replacement);
  }

  // Replace any remaining placeholders with undefined check
  code = code.replace(/\{\{input\.(\w+)\}\}/g, (_, key) => {
    const input = stepType.inputs.find(i => i.id === key);
    if (input?.default !== undefined) {
      return typeof input.default === 'string' ? input.default : JSON.stringify(input.default);
    }
    return 'undefined';
  });

  return code;
}

/**
 * Generate all step code for a plan
 */
export function generatePlanCode(plan: WorkflowPlan): Array<{ stepName: string; code: string }> {
  return plan.steps.map(step => ({
    stepName: step.name,
    code: generateStepCode(step),
  }));
}

/**
 * Convert common schedule descriptions to cron
 */
export function scheduleToCron(description: string): string {
  const lowered = description.toLowerCase();

  // Common patterns
  if (lowered.includes('every minute')) return '* * * * *';
  if (lowered.includes('every 5 minute')) return '*/5 * * * *';
  if (lowered.includes('every 15 minute')) return '*/15 * * * *';
  if (lowered.includes('every 30 minute') || lowered.includes('every half hour')) return '*/30 * * * *';
  if (lowered.includes('every hour') || lowered.includes('hourly')) return '0 * * * *';
  if (lowered.includes('every 2 hour')) return '0 */2 * * *';
  if (lowered.includes('every 6 hour')) return '0 */6 * * *';
  if (lowered.includes('every 12 hour')) return '0 */12 * * *';
  
  // Daily patterns
  const timeMatch = lowered.match(/(?:daily|every day).*?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (timeMatch) {
    let hour = parseInt(timeMatch[1]);
    const minute = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
    const ampm = timeMatch[3]?.toLowerCase();
    
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    
    return `${minute} ${hour} * * *`;
  }
  
  if (lowered.includes('daily') || lowered.includes('every day')) return '0 9 * * *'; // Default 9am
  if (lowered.includes('weekly') || lowered.includes('every week')) return '0 9 * * 1'; // Monday 9am
  if (lowered.includes('monthly') || lowered.includes('every month')) return '0 9 1 * *'; // 1st of month 9am

  // Market hours
  if (lowered.includes('market hours')) return '*/15 9-16 * * 1-5';

  // Default to hourly
  return '0 * * * *';
}

export default {
  generateWorkflowPlan,
  generateSimplePlan,
  validateWorkflowPlan,
  applyUserInputs,
  isPlanReady,
  generateStepCode,
  generatePlanCode,
  scheduleToCron,
};

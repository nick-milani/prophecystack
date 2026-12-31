/**
 * AI-Driven Prompt Generator
 * 
 * This service automatically generates user prompts based on workflow steps.
 * Instead of manually defining prompts for each template, this analyzes
 * the workflow and determines what information is needed from the user.
 * 
 * Benefits:
 * - Scales to thousands of templates without manual prompt definitions
 * - Ensures consistency across templates
 * - Automatically handles dependencies and conditional prompts
 * - Uses AI to determine appropriate prompt types and labels
 */

import Anthropic from '@anthropic-ai/sdk';
import { TemplatePrompt } from './index';

// Step types and their required inputs
interface StepInputRequirement {
  varName: string;
  description: string;
  suggestedType: TemplatePrompt['type'];
  required: boolean;
  dependsOn?: string; // Another var that must have a specific value
  dependsOnValue?: string;
}

// Known step types and their input requirements
const STEP_INPUT_REQUIREMENTS: Record<string, StepInputRequirement[]> = {
  get_weather: [
    { varName: 'location_source', description: 'How to get location', suggestedType: 'data_source', required: true },
    { varName: 'location', description: 'City for weather', suggestedType: 'city', required: false, dependsOn: 'location_source', dependsOnValue: 'manual' },
  ],
  get_stock_price: [
    { varName: 'stock_symbol', description: 'Stock ticker symbol', suggestedType: 'text', required: true },
  ],
  check_condition: [
    { varName: 'alert_type', description: 'Type of condition to check', suggestedType: 'select', required: true },
    { varName: 'target_price', description: 'Target price threshold', suggestedType: 'currency', required: false, dependsOn: 'alert_type', dependsOnValue: 'drops_below' },
    { varName: 'target_price_above', description: 'Target price threshold', suggestedType: 'currency', required: false, dependsOn: 'alert_type', dependsOnValue: 'rises_above' },
  ],
  send_sms: [
    { varName: 'phone', description: 'Phone number', suggestedType: 'phone', required: true },
    { varName: 'message', description: 'Message content', suggestedType: 'text', required: false }, // Often auto-generated
  ],
  send_email: [
    { varName: 'email', description: 'Email address', suggestedType: 'email', required: true },
  ],
  notify: [
    { varName: 'delivery_channels', description: 'Notification channels', suggestedType: 'delivery_channels', required: true },
    { varName: 'email', description: 'Email for notifications', suggestedType: 'email', required: false, dependsOn: 'delivery_channels', dependsOnValue: 'email' },
    { varName: 'phone', description: 'Phone for SMS', suggestedType: 'phone', required: false, dependsOn: 'delivery_channels', dependsOnValue: 'sms' },
  ],
  ai_analysis: [
    { varName: 'style', description: 'Style preference', suggestedType: 'select', required: false },
  ],
  monitor_social: [
    { varName: 'social_source', description: 'Social platform', suggestedType: 'data_source', required: true },
    { varName: 'ex_handle', description: 'Username to monitor', suggestedType: 'text', required: true },
  ],
  check_birthdays: [
    { varName: 'birthday_source', description: 'Source of birthday data', suggestedType: 'data_source', required: true },
  ],
  scrape_twitter: [
    { varName: 'query', description: 'Search query', suggestedType: 'text', required: false }, // Usually pre-defined
  ],
  aggregate_spending: [
    { varName: 'spending_source', description: 'Source of spending data', suggestedType: 'data_source', required: true },
  ],
};

// Common prompt enhancements
const PROMPT_ENHANCEMENTS: Record<string, Partial<TemplatePrompt>> = {
  delivery_channels: {
    label: 'How should I notify you?',
    defaultValue: 'push',
  },
  email: {
    label: 'Your email address',
    placeholder: 'you@example.com',
  },
  phone: {
    label: 'Your phone number',
    placeholder: '+1 (555) 123-4567',
  },
  style: {
    label: 'What is your preferred style?',
    defaultValue: 'casual',
    options: [
      { value: 'casual', label: 'Casual & Comfortable' },
      { value: 'professional', label: 'Business Professional' },
      { value: 'business_casual', label: 'Business Casual' },
      { value: 'streetwear', label: 'Streetwear / Trendy' },
      { value: 'minimalist', label: 'Minimalist' },
      { value: 'sporty', label: 'Sporty / Athleisure' },
    ],
  },
  alert_type: {
    label: 'Alert when price...',
    defaultValue: 'drops_below',
    options: [
      { value: 'drops_below', label: 'Drops below a price' },
      { value: 'rises_above', label: 'Rises above a price' },
      { value: 'any_change', label: 'Changes significantly (5%+)' },
    ],
  },
  check_frequency: {
    label: 'How often should I check?',
    defaultValue: 'hourly',
    options: [
      { value: 'hourly', label: 'Every hour' },
      { value: 'every_15m', label: 'Every 15 minutes' },
      { value: 'every_30m', label: 'Every 30 minutes' },
      { value: 'daily', label: 'Once daily' },
    ],
  },
};

interface WorkflowStep {
  type: string;
  config: Record<string, unknown>;
}

interface MinimalTemplate {
  id: string;
  name: string;
  description: string;
  workflow: {
    triggerType: 'schedule' | 'event';
    scheduleDefault?: string;
    steps: WorkflowStep[];
  };
}

/**
 * Analyze workflow steps to extract variable references
 */
function extractVariableReferences(steps: WorkflowStep[]): Set<string> {
  const variables = new Set<string>();
  
  for (const step of steps) {
    for (const [key, value] of Object.entries(step.config)) {
      // Variables are typically named with 'Var' suffix in config
      if (key.endsWith('Var') && typeof value === 'string') {
        variables.add(value);
      }
      // Also check for direct template variables like {{variable}}
      if (typeof value === 'string') {
        const matches = value.match(/\{\{(\w+)\}\}/g);
        if (matches) {
          for (const match of matches) {
            variables.add(match.replace(/\{\{|\}\}/g, ''));
          }
        }
      }
    }
  }
  
  return variables;
}

/**
 * Generate prompts from workflow steps using rule-based analysis
 */
export function generatePromptsFromWorkflow(template: MinimalTemplate): TemplatePrompt[] {
  const prompts: TemplatePrompt[] = [];
  const addedVars = new Set<string>();
  const referencedVars = extractVariableReferences(template.workflow.steps);
  
  // First pass: collect all required inputs from steps
  for (const step of template.workflow.steps) {
    const requirements = STEP_INPUT_REQUIREMENTS[step.type] || [];
    
    for (const req of requirements) {
      // Skip if already added
      if (addedVars.has(req.varName)) continue;
      
      // Check if this variable is actually used in the config
      const configKeys = Object.keys(step.config);
      const isUsedInStep = configKeys.some(k => {
        const val = step.config[k];
        return (k.endsWith('Var') && val === req.varName) || 
               (typeof val === 'string' && val.includes(`{{${req.varName}}}`));
      });
      
      // Also check if it's referenced anywhere
      const isReferenced = referencedVars.has(req.varName);
      
      if (!isUsedInStep && !isReferenced) continue;
      
      // Create prompt
      const enhancement = PROMPT_ENHANCEMENTS[req.varName] || {};
      const prompt: TemplatePrompt = {
        id: req.varName,
        type: req.suggestedType,
        label: enhancement.label || formatLabel(req.varName, req.description),
        placeholder: enhancement.placeholder,
        required: req.required,
        defaultValue: enhancement.defaultValue,
        options: enhancement.options,
        ...(req.dependsOn && {
          showIf: {
            promptId: req.dependsOn,
            contains: req.dependsOnValue || '',
          },
        }),
      };
      
      // Add data type for data_source prompts
      if (req.suggestedType === 'data_source') {
        prompt.dataType = getDataTypeFromStepType(step.type);
      }
      
      prompts.push(prompt);
      addedVars.add(req.varName);
    }
  }
  
  // Add schedule prompt for scheduled triggers
  if (template.workflow.triggerType === 'schedule') {
    // Check if a time prompt is needed (daily schedules)
    const scheduleDefault = template.workflow.scheduleDefault?.toLowerCase() || '';
    if (scheduleDefault.includes('daily') || scheduleDefault.includes('morning') || scheduleDefault.includes('evening')) {
      if (!addedVars.has('schedule') && !addedVars.has('time')) {
        prompts.push({
          id: 'schedule_time',
          type: 'time',
          label: 'What time should this run?',
          required: true,
          defaultValue: extractDefaultTime(scheduleDefault),
        });
      }
    }
  }
  
  // Sort prompts: required first, then data sources, then others, then conditional
  return sortPrompts(prompts);
}

/**
 * Format a variable name into a human-readable label
 */
function formatLabel(varName: string, description: string): string {
  if (description) return description;
  
  // Convert snake_case to Title Case
  return varName
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Get data type for data_source prompts based on step type
 */
function getDataTypeFromStepType(stepType: string): string {
  const mapping: Record<string, string> = {
    get_weather: 'weather',
    check_birthdays: 'birthdays',
    monitor_social: 'social_posts',
    aggregate_spending: 'transactions',
  };
  return mapping[stepType] || 'data';
}

/**
 * Extract default time from schedule description
 */
function extractDefaultTime(scheduleDefault: string): string {
  // Match patterns like "7am", "6pm", "08:00"
  const timeMatch = scheduleDefault.match(/(\d{1,2})(:\d{2})?\s*(am|pm)?/i);
  if (timeMatch) {
    let hour = parseInt(timeMatch[1]);
    const minutes = timeMatch[2] ? timeMatch[2].slice(1) : '00';
    const period = timeMatch[3]?.toLowerCase();
    
    if (period === 'pm' && hour < 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    
    return `${hour.toString().padStart(2, '0')}:${minutes}`;
  }
  
  // Defaults based on keywords
  if (scheduleDefault.includes('morning')) return '07:00';
  if (scheduleDefault.includes('evening')) return '18:00';
  if (scheduleDefault.includes('night')) return '21:00';
  
  return '08:00';
}

/**
 * Sort prompts in a logical order
 */
function sortPrompts(prompts: TemplatePrompt[]): TemplatePrompt[] {
  return prompts.sort((a, b) => {
    // Required prompts first
    if (a.required !== b.required) return a.required ? -1 : 1;
    
    // Conditional prompts (showIf) go after their dependencies
    if (a.showIf && !b.showIf) return 1;
    if (!a.showIf && b.showIf) return -1;
    
    // Data sources early (they often unlock other options)
    if (a.type === 'data_source' && b.type !== 'data_source') return -1;
    if (a.type !== 'data_source' && b.type === 'data_source') return 1;
    
    // Delivery channels and schedule near the end
    if (a.type === 'delivery_channels' && b.type !== 'delivery_channels') return 1;
    if (a.type !== 'delivery_channels' && b.type === 'delivery_channels') return -1;
    
    if (a.type === 'time' && b.type !== 'time') return 1;
    if (a.type !== 'time' && b.type === 'time') return -1;
    
    return 0;
  });
}

/**
 * Use AI to generate/refine prompts for a template
 * This is the most flexible approach for custom or complex templates
 */
export async function generatePromptsWithAI(
  template: MinimalTemplate,
  existingPrompts?: TemplatePrompt[]
): Promise<TemplatePrompt[]> {
  const client = new Anthropic();
  
  const systemPrompt = `You are an expert at designing user interfaces for automation workflows.
Your task is to analyze a workflow template and generate the prompts (form fields) needed to collect user input.

CRITICAL RULES:
1. Every prompt must have a unique 'id' that matches the variable names used in workflow steps
2. Use the most specific type for each input:
   - 'email' for email addresses
   - 'phone' for phone numbers  
   - 'city' for city/location names
   - 'currency' for prices/money
   - 'number' for numeric values
   - 'date' for dates
   - 'time' for times
   - 'select' for choices with predefined options
   - 'delivery_channels' for notification method selection
   - 'data_source' for choosing where data comes from
   - 'text' for everything else
3. Keep labels short, friendly, and conversational
4. Mark a prompt as required only if the workflow cannot function without it
5. Use showIf for conditional prompts (e.g., email field only if email delivery selected)
6. Never generate duplicate prompts for the same variable
7. Prompts should flow logically - data inputs first, then preferences, then delivery, then schedule

Return a JSON array of TemplatePrompt objects.`;

  const userPrompt = `Analyze this template and generate the necessary prompts:

Template Name: ${template.name}
Description: ${template.description}
Trigger Type: ${template.workflow.triggerType}
${template.workflow.scheduleDefault ? `Schedule: ${template.workflow.scheduleDefault}` : ''}

Workflow Steps:
${JSON.stringify(template.workflow.steps, null, 2)}

${existingPrompts ? `
Current prompts (review and fix any issues):
${JSON.stringify(existingPrompts, null, 2)}
` : ''}

Generate the optimal set of prompts. Return ONLY valid JSON array, no explanation.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2000,
      messages: [
        { role: 'user', content: userPrompt },
      ],
      system: systemPrompt,
    });

    const textContent = response.content.find(c => c.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      throw new Error('No text response from AI');
    }

    // Parse the JSON response
    const jsonMatch = textContent.text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error('Could not extract JSON from AI response');
    }

    const prompts = JSON.parse(jsonMatch[0]) as TemplatePrompt[];
    
    // Validate and clean up prompts
    return validateAndCleanPrompts(prompts, template);
  } catch (error) {
    console.error('AI prompt generation failed:', error);
    // Fall back to rule-based generation
    return generatePromptsFromWorkflow(template);
  }
}

/**
 * Validate and clean up AI-generated prompts
 */
function validateAndCleanPrompts(prompts: TemplatePrompt[], template: MinimalTemplate): TemplatePrompt[] {
  const seenIds = new Set<string>();
  const referencedVars = extractVariableReferences(template.workflow.steps);
  
  const validPrompts: TemplatePrompt[] = [];
  
  for (const prompt of prompts) {
    // Skip duplicates
    if (seenIds.has(prompt.id)) continue;
    seenIds.add(prompt.id);
    
    // Ensure required fields
    if (!prompt.id || !prompt.type || !prompt.label) continue;
    
    // Validate type
    const validTypes = [
      'email', 'phone', 'text', 'select', 'schedule', 'delivery_channels',
      'ai_tone', 'data_source', 'time', 'city', 'location', 'address',
      'date', 'datetime', 'number', 'currency', 'price'
    ];
    if (!validTypes.includes(prompt.type)) {
      prompt.type = 'text';
    }
    
    // Ensure required is boolean
    prompt.required = !!prompt.required;
    
    validPrompts.push(prompt);
  }
  
  return sortPrompts(validPrompts);
}

/**
 * Audit all templates and detect prompt issues
 */
export function auditTemplatePrompts(template: {
  name: string;
  prompts: TemplatePrompt[];
  workflow: { steps: WorkflowStep[] };
}): { issues: string[]; suggestions: string[] } {
  const issues: string[] = [];
  const suggestions: string[] = [];
  const promptIds = new Set(template.prompts.map(p => p.id));
  
  // Check for duplicate prompt IDs
  const idCounts: Record<string, number> = {};
  for (const prompt of template.prompts) {
    idCounts[prompt.id] = (idCounts[prompt.id] || 0) + 1;
  }
  for (const [id, count] of Object.entries(idCounts)) {
    if (count > 1) {
      issues.push(`Duplicate prompt ID '${id}' appears ${count} times`);
    }
  }
  
  // Check for referenced but missing variables
  const referencedVars = extractVariableReferences(template.workflow.steps);
  for (const varName of referencedVars) {
    // Common auto-generated vars to skip
    const autoVars = ['temperature', 'conditions', 'currentPrice', 'change'];
    if (autoVars.includes(varName)) continue;
    
    if (!promptIds.has(varName)) {
      suggestions.push(`Variable '${varName}' is used in workflow but has no matching prompt`);
    }
  }
  
  // Check for prompts with incorrect conditional dependencies
  for (const prompt of template.prompts) {
    if (prompt.showIf) {
      if (!promptIds.has(prompt.showIf.promptId)) {
        issues.push(`Prompt '${prompt.id}' has showIf dependency on non-existent prompt '${prompt.showIf.promptId}'`);
      }
    }
  }
  
  // Check for email/phone prompts without delivery channel dependency
  for (const prompt of template.prompts) {
    if (prompt.type === 'email' && !prompt.showIf) {
      const hasDeliveryChannels = template.prompts.some(p => p.type === 'delivery_channels');
      if (hasDeliveryChannels) {
        suggestions.push(`Email prompt '${prompt.id}' should have showIf condition based on delivery_channels`);
      }
    }
  }
  
  return { issues, suggestions };
}

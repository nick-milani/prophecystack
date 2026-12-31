/**
 * Schema-Driven Template System
 * 
 * Instead of hardcoding templates, define them declaratively using:
 * - Step registry IDs (auto-generates prompts from step schemas)
 * - Metadata (name, description, category, etc.)
 * - Workflow composition (which steps in what order)
 * 
 * This scales to 1000s of templates without hardcoding each one.
 */

import { STEP_REGISTRY, type StepTypeSchema } from '@/lib/engine/step-registry';

// ============================================
// TEMPLATE SCHEMA TYPES
// ============================================

export interface TemplateStepReference {
  stepId: string;                    // ID from STEP_REGISTRY
  name?: string;                      // Override step name (optional)
  config?: Record<string, unknown>;   // Step-specific config overrides
  // Map template prompt keys to step input IDs
  inputMapping?: Record<string, string>; // e.g., { 'ticker': 'symbol' }
}

export interface TemplateMetadata {
  templateId: string;
  name: string;
  description: string;
  category: 'social' | 'money' | 'entertainment' | 'daily' | 'petty' | 'career' | 'dating';
  icon: string;
  sfSymbol: string;
  viralAngle?: string;
  isWorldwide?: boolean;
}

export interface TemplateSchedule {
  triggerType: 'schedule' | 'manual' | 'webhook';
  scheduleDefault?: string;          // Cron expression or human-readable
  timezone?: string;
}

export interface TemplateSchema {
  metadata: TemplateMetadata;
  schedule: TemplateSchedule;
  steps: TemplateStepReference[];
  // Optional: Custom prompts that aren't from step registry
  customPrompts?: Array<{
    key: string;
    label: string;
    type: 'text' | 'select' | 'multiselect' | 'number' | 'email' | 'phone';
    placeholder?: string;
    options?: string[];
    required?: boolean;
    defaultValue?: string;
  }>;
}

// ============================================
// TEMPLATE SCHEMA DEFINITIONS
// ============================================

export const TEMPLATE_SCHEMAS: TemplateSchema[] = [
  {
    metadata: {
      templateId: 'daily-horoscope',
      name: 'Daily Horoscope',
      description: 'Get a personalized horoscope reading based on your zodiac sign',
      category: 'daily',
      icon: '🔮',
      sfSymbol: 'sparkles',
      viralAngle: 'Share your cosmic destiny with friends!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 8 * * *',
    },
    steps: [
      {
        stepId: 'ai_generate',
        config: {
          prompt: 'Generate a mystical and inspiring daily horoscope for {{zodiac_sign}} for today. Include love, career, and a lucky number.',
        },
        inputMapping: { 'zodiac_sign': 'focus_area' },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'zodiac_sign',
        label: 'Your Zodiac Sign',
        type: 'select',
        options: ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'stock-price-alert',
      name: 'Stock Price Alert',
      description: 'Get notified when a stock hits your target price',
      category: 'money',
      icon: '📈',
      sfSymbol: 'chart.line.uptrend.xyaxis',
      viralAngle: 'Never miss a trading opportunity!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '*/15 9-16 * * 1-5',
    },
    steps: [
      {
        stepId: 'get_stock_price',
        inputMapping: { 'ticker': 'symbol' },
      },
      {
        stepId: 'check_condition',
        config: {
          conditionVar: 'alert_type',
          targetPriceVar: 'target_price',
        },
      },
      {
        stepId: 'notify',
        config: { conditional: true },
      },
    ],
    customPrompts: [
      {
        key: 'ticker',
        label: 'Stock Ticker (e.g. AAPL)',
        type: 'text',
        placeholder: 'AAPL',
        required: true,
      },
      {
        key: 'target_price',
        label: 'Target Price ($)',
        type: 'number',
        placeholder: '150',
        required: true,
      },
      {
        key: 'alert_type',
        label: 'Alert When',
        type: 'select',
        options: ['drops_below', 'rises_above'],
        defaultValue: 'drops_below',
      },
    ],
  },
  {
    metadata: {
      templateId: 'weather-outfit',
      name: 'Weather Outfit Suggester',
      description: 'Get outfit recommendations based on today\'s weather',
      category: 'daily',
      icon: '👕',
      sfSymbol: 'tshirt',
      viralAngle: 'Always dress perfectly for the weather!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 7 * * *',
    },
    steps: [
      {
        stepId: 'get_weather',
        config: { locationSourceVar: 'location_source' },
      },
      {
        stepId: 'ai_outfit',
        config: { styleVar: 'style' },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'location_source',
        label: 'Location Source',
        type: 'select',
        options: ['location-auto', 'manual'],
        defaultValue: 'manual',
      },
      {
        key: 'style',
        label: 'Your Style',
        type: 'select',
        options: ['Casual', 'Business', 'Sporty', 'Elegant'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'motivational-quote',
      name: 'Daily Motivation',
      description: 'Start your day with an inspiring quote',
      category: 'daily',
      icon: '💪',
      sfSymbol: 'bolt.heart',
      viralAngle: 'Share motivation with your network!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 6 * * *',
    },
    steps: [
      {
        stepId: 'ai_generate',
        config: {
          prompt: 'Generate an inspiring and unique motivational quote about {{focus_area}}. Make it memorable and shareable.',
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'focus_area',
        label: 'Focus Area',
        type: 'select',
        options: ['Success', 'Fitness', 'Relationships', 'Creativity', 'Mindfulness'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'crypto-tracker',
      name: 'Crypto Price Alert',
      description: 'Track cryptocurrency prices and get alerts',
      category: 'money',
      icon: '🪙',
      sfSymbol: 'bitcoinsign.circle',
      viralAngle: 'Stay ahead of the crypto market!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 * * * *',
    },
    steps: [
      {
        stepId: 'get_stock_price',
        inputMapping: { 'coin': 'symbol' },
      },
      {
        stepId: 'check_condition',
        config: {
          conditionVar: 'alert_type',
        },
      },
      {
        stepId: 'notify',
        config: { conditional: true },
      },
    ],
    customPrompts: [
      {
        key: 'coin',
        label: 'Cryptocurrency',
        type: 'select',
        options: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'ADA-USD', 'DOGE-USD'],
        required: true,
      },
      {
        key: 'alert_type',
        label: 'Alert When',
        type: 'select',
        options: ['any_change'],
        defaultValue: 'any_change',
      },
    ],
  },
  {
    metadata: {
      templateId: 'meal-planner',
      name: 'Daily Meal Ideas',
      description: 'Get personalized meal suggestions for today',
      category: 'daily',
      icon: '🍽️',
      sfSymbol: 'fork.knife',
      viralAngle: 'Never wonder what to eat again!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 10 * * *',
    },
    steps: [
      {
        stepId: 'ai_generate',
        config: {
          prompt: 'Suggest 3 {{diet}} {{cuisine}} meals for today: breakfast, lunch, and dinner. Keep it simple and delicious.',
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'diet',
        label: 'Dietary Preference',
        type: 'select',
        options: ['No restrictions', 'Vegetarian', 'Vegan', 'Keto', 'Gluten-free'],
        required: true,
      },
      {
        key: 'cuisine',
        label: 'Favorite Cuisine',
        type: 'select',
        options: ['Any', 'Italian', 'Asian', 'Mexican', 'Mediterranean', 'American'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'birthday-reminder',
      name: 'Birthday Reminder',
      description: 'Never forget important birthdays',
      category: 'social',
      icon: '🎂',
      sfSymbol: 'gift',
      viralAngle: 'Be the friend who always remembers!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 9 * * *',
    },
    steps: [
      {
        stepId: 'check_birthdays',
        config: { sourceVar: 'birthday_source' },
      },
      {
        stepId: 'generate_message',
        config: {
          type: 'birthday_wish',
          toneVar: 'ai_tone',
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'birthday_source',
        label: 'Birthday Source',
        type: 'select',
        options: ['manual'],
        defaultValue: 'manual',
      },
      {
        key: 'ai_tone',
        label: 'Message Tone',
        type: 'select',
        options: ['warm', 'funny', 'sincere', 'casual'],
        defaultValue: 'warm',
      },
    ],
  },
  {
    metadata: {
      templateId: 'news-digest',
      name: 'Morning News Digest',
      description: 'Get a summary of top news stories',
      category: 'daily',
      icon: '📰',
      sfSymbol: 'newspaper',
      viralAngle: 'Stay informed in 30 seconds!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 7 * * *',
    },
    steps: [
      {
        stepId: 'scrape_twitter',
        config: {
          query: '{{topics}}',
        },
      },
      {
        stepId: 'ai_summarize',
        config: {
          style: 'digest',
          maxItems: 5,
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'topics',
        label: 'Topics',
        type: 'multiselect',
        options: ['Tech', 'Business', 'Sports', 'Entertainment', 'World', 'Science'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'fitness-reminder',
      name: 'Workout Reminder',
      description: 'Stay on track with your fitness goals',
      category: 'daily',
      icon: '🏋️',
      sfSymbol: 'figure.run',
      viralAngle: 'Crush your fitness goals!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 6 * * *',
    },
    steps: [
      {
        stepId: 'ai_generate',
        config: {
          prompt: 'Create a quick 20-minute {{workout_type}} routine. Include warm-up and cool-down.',
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'workout_type',
        label: 'Workout Type',
        type: 'select',
        options: ['Gym', 'Running', 'Yoga', 'Home workout', 'Swimming'],
        required: true,
      },
      {
        key: 'time',
        label: 'Preferred Time',
        type: 'select',
        options: ['Morning', 'Afternoon', 'Evening'],
        required: false,
      },
    ],
  },
  {
    metadata: {
      templateId: 'dating-icebreaker',
      name: 'Dating Icebreakers',
      description: 'Get creative conversation starters',
      category: 'dating',
      icon: '💬',
      sfSymbol: 'heart.text.square',
      viralAngle: 'Never run out of things to say!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'manual',
    },
    steps: [
      {
        stepId: 'ai_generate',
        config: {
          prompt: 'Generate 3 {{vibe}} opening messages for someone who likes {{their_interest}}. Be original and engaging.',
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'their_interest',
        label: 'Their Interest/Hobby',
        type: 'text',
        placeholder: 'hiking, photography',
        required: true,
      },
      {
        key: 'vibe',
        label: 'Your Vibe',
        type: 'select',
        options: ['Funny', 'Charming', 'Intellectual', 'Flirty'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'excuse-generator',
      name: 'Excuse Generator',
      description: 'Generate believable excuses for any situation',
      category: 'petty',
      icon: '🙈',
      sfSymbol: 'person.fill.questionmark',
      viralAngle: 'Get out of anything with style!',
      isWorldwide: true,
    },
    schedule: {
      triggerType: 'manual',
    },
    steps: [
      {
        stepId: 'ai_generate',
        config: {
          prompt: 'Generate a {{believability}} excuse to get out of: {{event}}. Make it creative!',
        },
      },
      {
        stepId: 'notify',
      },
    ],
    customPrompts: [
      {
        key: 'event',
        label: 'What do you need to skip?',
        type: 'text',
        placeholder: 'Team building event',
        required: true,
      },
      {
        key: 'believability',
        label: 'How believable?',
        type: 'select',
        options: ['Totally plausible', 'Slightly suspicious', 'Obviously fake but funny'],
        required: true,
      },
    ],
  },
  {
    metadata: {
      templateId: 'smart-email-cleanup',
      name: 'Smart Email Cleanup',
      description: 'AI archives emails or sends kind responses automatically',
      category: 'daily',
      icon: '📧',
      sfSymbol: 'envelope.badge',
      viralAngle: 'POV: Your inbox cleans itself while you sleep',
      isWorldwide: true, // Available to all countries
    },
    schedule: {
      triggerType: 'schedule',
      scheduleDefault: '0 9,18 * * *', // Morning (9am) and evening (6pm)
    },
    steps: [
      {
        stepId: 'fetch_data',
        name: 'Fetch Unread Gmail Messages',
        config: {
          url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults={{email_limit}}&q=in:inbox%20is:unread',
          oauthProvider: 'gmail', // Generic OAuth provider name
        },
      },
      {
        stepId: 'ai_analysis',
        name: 'Analyze & Decide: Archive or Respond',
        config: {
          goal: `Analyze each email from the previous step and decide:

1. **Can it be safely archived?** (spam, newsletters, automated notifications, receipts)
2. **Does it need a response?** (personal messages, questions, actionable items)

For emails needing responses, generate a short (under 50 words) but kind reply.

Return ONLY valid JSON:
{
  "emails": [
    {
      "id": "message_id",
      "subject": "Email subject",
      "from": "sender@email.com",
      "action": "archive" | "respond",
      "response": "Short kind reply (only if action is 'respond')",
      "reason": "Why this action"
    }
  ],
  "summary": "Processed X emails: Y archived, Z responded"
}

Response tone: {{response_tone}}`
        },
      },
      {
        stepId: 'fetch_data',
        name: 'Archive Safe Emails',
        config: {
          url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify',
          method: 'POST',
          oauthProvider: 'gmail',
          extractFromPreviousStep: 'emails',
          extractPath: "emails.filter(e => e.action === 'archive').map(e => e.id)",
          body: {
            removeLabelIds: ['INBOX']
          },
        },
      },
      {
        stepId: 'send_email',
        name: 'Send Kind Replies',
        config: {
          iterateOverEmails: true,
        },
      },
      {
        stepId: 'fetch_data',
        name: 'Archive Replied Emails',
        config: {
          url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify',
          method: 'POST',
          oauthProvider: 'gmail',
          extractFromPreviousStep: 'emails',
          extractPath: "emails.filter(e => e.action === 'respond').map(e => e.id)",
          body: {
            removeLabelIds: ['INBOX']
          },
        },
      },
      {
        stepId: 'notify',
        name: 'Summary Notification',
        config: {
          format: 'notification',
          subject: '📧 Email Cleanup Complete'
        },
      },
    ],
    customPrompts: [
      {
        key: 'email_limit',
        label: 'How many emails to process?',
        type: 'select',
        options: ['10', '25', '50'],
        defaultValue: '25',
        required: true,
      },
      {
        key: 'response_tone',
        label: 'Response Tone',
        type: 'select',
        options: ['Friendly', 'Professional', 'Brief', 'Warm'],
        defaultValue: 'Friendly',
        required: true,
      },
    ],
  },
  // EXAMPLE: Email Management Template (commented out - shows schema format)
  // {
  //   metadata: {
  //     templateId: 'smart-email-cleanup',
  //     name: 'Smart Email Cleanup',
  //     description: 'AI archives emails or sends kind responses automatically',
  //     category: 'daily',
  //     icon: '📧',
  //     sfSymbol: 'envelope.badge',
  //     viralAngle: 'POV: Your inbox cleans itself while you sleep',
  //     isWorldwide: true,
  //   },
  //   schedule: {
  //     triggerType: 'schedule',
  //     scheduleDefault: '0 9,18 * * *', // Morning and evening cleanup
  //   },
  //   steps: [
  //     {
  //       stepId: 'fetch_api',
  //       config: {
  //         url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages',
  //         method: 'GET',
  //         headers: {
  //           'Authorization': 'Bearer {{gmail_token}}'
  //         }
  //       },
  //       name: 'Fetch Gmail Messages',
  //     },
  //     {
  //       stepId: 'ai_analysis',
  //       config: {
  //         goal: 'For each email, determine: 1) Can it be safely archived? 2) Does it need a response? 3) If response needed, what\'s a short (under 50 words) but kind reply? Return JSON: {emails: [{id, subject, action: "archive"|"respond", response?: "short reply text"}]}'
  //       },
  //       name: 'Analyze Emails',
  //     },
  //     {
  //       stepId: 'fetch_api',
  //       config: {
  //         method: 'POST',
  //         url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/{{email.id}}/modify',
  //         headers: {
  //           'Authorization': 'Bearer {{gmail_token}}',
  //           'Content-Type': 'application/json'
  //         },
  //         body: {
  //           addLabelIds: [],
  //           removeLabelIds: ['INBOX']
  //         }
  //       },
  //       name: 'Archive Emails',
  //     },
  //     {
  //       stepId: 'send_email',
  //       config: {
  //         subjectVar: 'reply_subject',
  //         bodyVar: 'reply_body',
  //         toVar: 'recipient_email'
  //       },
  //       name: 'Send Replies',
  //     },
  //     {
  //       stepId: 'notify',
  //       config: {
  //         format: 'notification'
  //       }
  //     },
  //   ],
  //   customPrompts: [
  //     {
  //       key: 'email_limit',
  //       label: 'How many emails to process?',
  //       type: 'select',
  //       options: ['10', '25', '50'],
  //       defaultValue: '25',
  //       required: true,
  //     },
  //     {
  //       key: 'response_tone',
  //       label: 'Response Tone',
  //       type: 'select',
  //       options: ['Friendly', 'Professional', 'Brief'],
  //       defaultValue: 'Friendly',
  //       required: true,
  //     },
  //   ],
  // },
];

// ============================================
// STEP REGISTRY TO STEP GENERATOR MAPPING
// ============================================

/**
 * Map step registry IDs to step generator types
 * This bridges the gap between the registry and the existing step generator
 */
function mapStepRegistryIdToGeneratorType(stepId: string): string {
  const mapping: Record<string, string> = {
    // Data fetching
    'fetch_stock_price': 'get_stock_price',
    'get_stock_price': 'get_stock_price',
    'fetch_weather': 'get_weather',
    'get_weather': 'get_weather',
    
    // AI steps
    'ai_generate': 'ai_generate',
    'ai_process': 'ai_process',
    'ai_summarize': 'ai_summarize',
    'ai_analysis': 'ai_analysis',
    'ai_outfit': 'ai_outfit',
    
    // Notifications
    'notify': 'notify',
    'send_email': 'send_email',
    'send_sms': 'send_sms',
    
    // Logic
    'check_condition': 'check_condition',
    'check_birthdays': 'check_birthdays',
    'generate_message': 'generate_message',
    
    // Data processing
    'scrape_twitter': 'scrape_twitter',
    'aggregate_spending': 'aggregate_spending',
    'ai_commentary': 'ai_commentary',
    
    // Generic API calls (fallback to generic step)
    'fetch_api': 'fetch_data', // Maps to generateFetchStep or generateGenericStep
  };
  
  return mapping[stepId] || stepId; // Fallback to stepId if not mapped
}

// ============================================
// SCHEMA TO TEMPLATE CONVERTER
// ============================================

/**
 * Convert a template schema to a full template with auto-generated prompts
 */
export function schemaToTemplate(schema: TemplateSchema): {
  templateId: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  sfSymbol: string;
  viralAngle?: string;
  promptsJson: unknown[];
  workflowJson: {
    triggerType: string;
    scheduleDefault?: string;
    steps: Array<{
      name: string;
      type: string;
      config: Record<string, unknown>;
    }>;
  };
  isWorldwide: boolean;
} {
  const prompts: unknown[] = [];
  
  // Collect prompts from step registry
  for (const stepRef of schema.steps) {
    // Skip steps that don't need user input
    const stepConfig = stepRef.config || {};
    if (
      stepConfig.iterateOverEmails === true || 
      stepConfig.skipUserPrompts === true ||
      stepConfig.extractFromPreviousStep // Steps that extract data from previous steps don't need user input
    ) {
      continue; // Skip generating prompts for this step
    }
    
    // Map legacy step IDs to registry IDs
    let registryStepId = stepRef.stepId;
    if (stepRef.stepId === 'ai_generate') {
      registryStepId = 'ai_generate_text'; // Map to actual registry ID
    }
    
    const stepSchema = STEP_REGISTRY.find(s => s.id === registryStepId);
    
    if (stepSchema) {
      // Generate prompts from step inputs
      for (const input of stepSchema.inputs) {
        // Skip inputs that are already provided in the step config
        // For example, if step config has 'prompt', don't generate a prompt for the 'prompt' input
        if (stepConfig[input.id] !== undefined) {
          continue; // This input is already provided in config
        }
        
        // Only include REQUIRED inputs from step registry
        // Optional inputs should be defined in customPrompts if needed
        if (input.required) {
          // Map step input ID to template prompt key
          const promptKey = stepRef.inputMapping 
            ? Object.entries(stepRef.inputMapping).find(([_, stepInputId]) => stepInputId === input.id)?.[0]
            : input.id;
          
          if (promptKey && !prompts.find((p: any) => p.key === promptKey)) {
            prompts.push({
              key: promptKey,
              label: input.label,
              type: input.type,
              placeholder: input.placeholder,
              required: input.required,
              options: input.options?.map(opt => typeof opt === 'string' ? opt : opt.value),
              defaultValue: input.default,
            });
          }
        }
      }
    }
  }
  
  // Add custom prompts
  if (schema.customPrompts) {
    for (const customPrompt of schema.customPrompts) {
      if (!prompts.find((p: any) => p.key === customPrompt.key)) {
        prompts.push(customPrompt);
      }
    }
  }
  
    // Build workflow steps
    const workflowSteps = schema.steps.map((stepRef, index) => {
      // Map legacy step IDs to registry IDs
      let registryStepId = stepRef.stepId;
      if (stepRef.stepId === 'ai_generate') {
        registryStepId = 'ai_generate_text'; // Map to actual registry ID
      }
      
      const stepSchema = STEP_REGISTRY.find(s => s.id === registryStepId);
      
      if (!stepSchema) {
        // Fallback: use stepId as type if not in registry (for legacy step types)
        const stepGeneratorType = mapStepRegistryIdToGeneratorType(stepRef.stepId);
        return {
          name: stepRef.name || stepRef.stepId,
          type: stepGeneratorType,
          config: stepRef.config || {},
        };
      }
      
      // Build config from step schema defaults + overrides
      // Start with any config specified directly in the schema
      const config: Record<string, unknown> = { ...(stepRef.config || {}) };
      
      // Map template prompt keys to step config via inputMapping
      // The step generator expects specific config keys like 'symbolVar', 'locationSourceVar', etc.
      if (stepRef.inputMapping) {
        for (const [templateKey, stepInputId] of Object.entries(stepRef.inputMapping)) {
          // Map to the format expected by step generator based on step type
          let configKey: string;
          if (stepRef.stepId === 'get_stock_price' || stepRef.stepId === 'fetch_stock_price') {
            configKey = 'symbolVar';
          } else if (stepRef.stepId === 'get_weather' || stepRef.stepId === 'fetch_weather') {
            configKey = 'locationSourceVar';
          } else if (stepRef.stepId === 'check_condition') {
            // For check_condition, map based on the stepInputId
            configKey = stepInputId === 'alert_type' ? 'conditionVar' :
                       stepInputId === 'target_price' ? 'targetPriceVar' :
                       stepInputId === 'target_price_above' ? 'targetPriceAboveVar' :
                       `${stepInputId}Var`;
          } else {
            // Default: use stepInputId with Var suffix
            configKey = `${stepInputId}Var`;
          }
          // Only set if not already in config (direct config takes precedence)
          if (!(configKey in config)) {
            config[configKey] = templateKey;
          }
        }
      }
      
      // Map step registry IDs to step generator types
      const stepGeneratorType = mapStepRegistryIdToGeneratorType(stepRef.stepId);
      
      return {
        name: stepRef.name || stepSchema.name,
        type: stepGeneratorType,
        config,
      };
    });
  
  return {
    templateId: schema.metadata.templateId,
    name: schema.metadata.name,
    description: schema.metadata.description,
    category: schema.metadata.category,
    icon: schema.metadata.icon,
    sfSymbol: schema.metadata.sfSymbol,
    viralAngle: schema.metadata.viralAngle,
    promptsJson: prompts,
    workflowJson: {
      triggerType: schema.schedule.triggerType,
      scheduleDefault: schema.schedule.scheduleDefault,
      steps: workflowSteps,
    },
    isWorldwide: schema.metadata.isWorldwide ?? true,
  };
}

/**
 * Convert all template schemas to full templates
 */
export function getAllTemplatesFromSchemas() {
  return TEMPLATE_SCHEMAS.map(schemaToTemplate);
}

/**
 * Get available step types for AI template generation
 * Returns a summary of step registry entries that can be used in templates
 */
export function getAvailableStepTypesForGeneration(): string {
  const stepTypes = STEP_REGISTRY.map(step => {
    const inputs = step.inputs.map(input => 
      `  - ${input.id} (${input.type}): ${input.label}${input.required ? ' [required]' : ''}`
    ).join('\n');
    
    return `- ${step.id}: ${step.name}
  Description: ${step.description}
  Category: ${step.category}
  Inputs:
${inputs}
  Outputs: ${step.outputs.map(o => o.id).join(', ')}`;
  }).join('\n\n');
  
  return stepTypes;
}

/**
 * Get step registry summary for AI prompts
 */
export function getStepRegistrySummary(): {
  byCategory: Record<string, Array<{ id: string; name: string; description: string }>>;
  allIds: string[];
} {
  const byCategory: Record<string, Array<{ id: string; name: string; description: string }>> = {};
  const allIds: string[] = [];
  
  for (const step of STEP_REGISTRY) {
    if (!byCategory[step.category]) {
      byCategory[step.category] = [];
    }
    byCategory[step.category].push({
      id: step.id,
      name: step.name,
      description: step.description,
    });
    allIds.push(step.id);
  }
  
  return { byCategory, allIds };
}

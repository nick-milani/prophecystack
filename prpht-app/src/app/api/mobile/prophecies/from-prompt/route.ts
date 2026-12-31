import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';
import { PREBUILT_TEMPLATES, type PreBuiltTemplate } from '@/lib/engine';
import Anthropic from '@anthropic-ai/sdk';
import { buildAgentPrompt } from '@/lib/ai/claude-sdk/agents/prompts';

const promptSchema = z.object({
  prompt: z.string().min(3).max(1000),
});

interface GeneratedPrompt {
  id: string;
  type: 'email' | 'phone' | 'text' | 'select' | 'schedule' | 'ai_tone' | 'delivery_channels' | 'data_source';
  label: string;
  placeholder?: string;
  required: boolean;
  defaultValue?: string;
  options?: { value: string; label: string }[];
  toneOptions?: { value: string; label: string; emoji: string }[];
  allowExamples?: boolean;
  examplesPlaceholder?: string;
  // Data source specific fields
  dataType?: string; // What kind of data: "birthdays", "contacts", "transactions", "calendar_events", etc.
  dataSourceOptions?: DataSourceOption[];
}

// Generic data source option - works for any prophecy type
interface DataSourceOption {
  id: string;
  type: 'integration' | 'manual' | 'url' | 'file' | 'api' | 'device';
  label: string;
  description?: string;
  icon: string; // SF Symbol or emoji
  integrationId?: string; // If type is 'integration', which integration to use
  requiresSetup: boolean; // Does this need integration setup?
  setupHint?: string; // "Connect your Facebook account"
  manualEntryConfig?: {
    // For manual entry, what fields to collect
    fields: Array<{
      id: string;
      label: string;
      type: 'text' | 'date' | 'email' | 'phone';
      placeholder?: string;
    }>;
    allowMultiple: boolean; // Can add multiple entries?
    itemLabel: string; // "birthday", "contact", etc.
  };
}

// Common data source configurations - Manual/no-setup options FIRST
const COMMON_DATA_SOURCES: Record<string, DataSourceOption[]> = {
  birthdays: [
    {
      id: 'manual',
      type: 'manual',
      label: 'Add Manually',
      description: "Enter birthdays yourself (easiest!)",
      icon: 'pencil',
      requiresSetup: false,
      manualEntryConfig: {
        fields: [
          { id: 'name', label: 'Name', type: 'text', placeholder: "Mom" },
          { id: 'date', label: 'Birthday', type: 'date' },
        ],
        allowMultiple: true,
        itemLabel: 'birthday',
      },
    },
    {
      id: 'google-sheets',
      type: 'integration',
      label: 'Google Sheets',
      description: 'Read from a spreadsheet',
      icon: 'tablecells',
      integrationId: 'google-sheets',
      requiresSetup: true,
      setupHint: 'Connect your Google account',
    },
    {
      id: 'apple-contacts',
      type: 'device',
      label: 'iPhone Contacts',
      description: 'Use birthdays from your phone contacts',
      icon: 'iphone',
      requiresSetup: false,
    },
    {
      id: 'google-contacts',
      type: 'integration',
      label: 'Google Contacts',
      description: 'Requires setup',
      icon: 'envelope.fill',
      integrationId: 'google-contacts',
      requiresSetup: true,
      setupHint: 'Connect your Google account',
    },
    {
      id: 'facebook',
      type: 'integration',
      label: 'Facebook',
      description: 'Requires setup',
      icon: 'person.2.fill',
      integrationId: 'facebook',
      requiresSetup: true,
      setupHint: 'Connect your Facebook account',
    },
  ],
  contacts: [
    {
      id: 'manual',
      type: 'manual',
      label: 'Enter Manually',
      description: 'Add contacts yourself',
      icon: 'pencil',
      requiresSetup: false,
      manualEntryConfig: {
        fields: [
          { id: 'name', label: 'Name', type: 'text' },
          { id: 'phone', label: 'Phone', type: 'phone' },
          { id: 'email', label: 'Email', type: 'email' },
        ],
        allowMultiple: true,
        itemLabel: 'contact',
      },
    },
    {
      id: 'apple-contacts',
      type: 'device',
      label: 'iPhone Contacts',
      icon: 'iphone',
      requiresSetup: false,
    },
    {
      id: 'google-contacts',
      type: 'integration',
      label: 'Google Contacts',
      description: 'Requires setup',
      icon: 'envelope.fill',
      integrationId: 'google-contacts',
      requiresSetup: true,
    },
  ],
  transactions: [
    {
      id: 'manual',
      type: 'manual',
      label: 'Enter Manually',
      description: 'Track spending yourself',
      icon: 'pencil',
      requiresSetup: false,
      manualEntryConfig: {
        fields: [
          { id: 'description', label: 'Description', type: 'text' },
          { id: 'amount', label: 'Amount', type: 'text', placeholder: '$0.00' },
          { id: 'date', label: 'Date', type: 'date' },
        ],
        allowMultiple: true,
        itemLabel: 'transaction',
      },
    },
    {
      id: 'csv',
      type: 'file',
      label: 'Upload CSV',
      description: 'Import from spreadsheet',
      icon: 'doc.fill',
      requiresSetup: false,
    },
    {
      id: 'plaid',
      type: 'integration',
      label: 'Bank Account',
      description: 'Requires setup',
      icon: 'banknote.fill',
      integrationId: 'plaid',
      requiresSetup: true,
      setupHint: 'Securely connect your bank',
    },
  ],
  calendar_events: [
    {
      id: 'apple-calendar',
      type: 'device',
      label: 'Apple Calendar',
      icon: 'calendar',
      requiresSetup: false,
    },
    {
      id: 'google-calendar',
      type: 'integration',
      label: 'Google Calendar',
      description: 'Requires setup',
      icon: 'calendar',
      integrationId: 'google-calendar',
      requiresSetup: true,
    },
    {
      id: 'outlook',
      type: 'integration',
      label: 'Outlook Calendar',
      description: 'Requires setup',
      icon: 'calendar',
      integrationId: 'microsoft-outlook',
      requiresSetup: true,
    },
  ],
  social_posts: [
    {
      id: 'rss',
      type: 'url',
      label: 'RSS Feed',
      description: 'Enter a feed URL (no setup needed)',
      icon: 'antenna.radiowaves.left.and.right',
      requiresSetup: false,
    },
    {
      id: 'twitter',
      type: 'integration',
      label: 'X (Twitter)',
      description: 'Requires setup',
      icon: 'bubble.left.fill',
      integrationId: 'twitter',
      requiresSetup: true,
    },
    {
      id: 'reddit',
      type: 'integration',
      label: 'Reddit',
      description: 'Requires setup',
      icon: 'text.bubble.fill',
      integrationId: 'reddit',
      requiresSetup: true,
    },
  ],
  weather: [
    {
      id: 'location-auto',
      type: 'device',
      label: 'Current Location',
      description: 'Use your phone location',
      icon: 'location.fill',
      requiresSetup: false,
    },
    {
      id: 'location-manual',
      type: 'manual',
      label: 'Enter Location',
      icon: 'mappin',
      requiresSetup: false,
      manualEntryConfig: {
        fields: [
          { id: 'city', label: 'City', type: 'text', placeholder: 'San Francisco' },
        ],
        allowMultiple: false,
        itemLabel: 'location',
      },
    },
  ],
  stocks: [
    {
      id: 'symbols',
      type: 'manual',
      label: 'Enter Stock Symbols',
      icon: 'chart.line.uptrend.xyaxis',
      requiresSetup: false,
      manualEntryConfig: {
        fields: [
          { id: 'symbol', label: 'Symbol', type: 'text', placeholder: 'AAPL' },
        ],
        allowMultiple: true,
        itemLabel: 'stock',
      },
    },
    {
      id: 'portfolio',
      type: 'integration',
      label: 'Brokerage Account',
      icon: 'building.columns.fill',
      integrationId: 'plaid-investments',
      requiresSetup: true,
    },
  ],
  spreadsheet_data: [
    {
      id: 'google-sheets',
      type: 'integration',
      label: 'Google Sheets',
      description: 'Read from a Google spreadsheet',
      icon: 'tablecells',
      integrationId: 'google-sheets',
      requiresSetup: true,
      setupHint: 'Connect your Google account',
    },
    {
      id: 'csv',
      type: 'file',
      label: 'Upload CSV',
      description: 'Import from a file',
      icon: 'doc.fill',
      requiresSetup: false,
    },
    {
      id: 'manual',
      type: 'manual',
      label: 'Enter Manually',
      icon: 'pencil',
      requiresSetup: false,
      manualEntryConfig: {
        fields: [
          { id: 'data', label: 'Data', type: 'text' },
        ],
        allowMultiple: true,
        itemLabel: 'entry',
      },
    },
  ],
};

// Helper to get data sources for a given data type
function getDataSourcesForType(dataType: string): DataSourceOption[] {
  return COMMON_DATA_SOURCES[dataType] || [
    {
      id: 'manual',
      type: 'manual',
      label: 'Enter Manually',
      icon: 'pencil',
      requiresSetup: false,
    },
  ];
}

interface ProphecyPreview {
  name: string;
  description: string;
  icon: string; // Emoji icon
  sfSymbol: string;
  schedule?: string;
  requiresIntegration?: string;
}

// Helper to get default emoji icon based on prophecy name
function getDefaultIcon(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('wear') || n.includes('weather') || n.includes('jacket') || n.includes('outfit')) return '👕';
  if (n.includes('twitter') || n.includes('drama')) return '🐦';
  if (n.includes('spending') || n.includes('roast') || n.includes('money')) return '🔥';
  if (n.includes('mom') || n.includes('text') || n.includes('message')) return '💕';
  if (n.includes('birthday')) return '🎂';
  if (n.includes('news') || n.includes('digest')) return '📰';
  if (n.includes('revenue') || n.includes('stripe')) return '💰';
  if (n.includes('morning') || n.includes('brief')) return '☀️';
  if (n.includes('email') || n.includes('mail')) return '📧';
  if (n.includes('slack')) return '💬';
  if (n.includes('calendar') || n.includes('meeting')) return '📅';
  if (n.includes('stock') || n.includes('crypto')) return '📈';
  if (n.includes('health') || n.includes('fitness')) return '💪';
  if (n.includes('reminder') || n.includes('alert')) return '🔔';
  if (n.includes('travel') || n.includes('flight')) return '✈️';
  return '✨';
}

interface AgentResponse {
  matchedTemplateId?: string;
  prompts: GeneratedPrompt[];
  prophecyPreview: ProphecyPreview;
  unsupportedReason?: string;
  prophecySteps?: { type: string; description: string; config: Record<string, unknown> }[];
  // New fields for handling unclear/infeasible requests
  needsClarification?: boolean;
  clarifyingQuestion?: string;
  clarifyingOptions?: { value: string; label: string }[];
  suggestAlternatives?: boolean;
  alternativeTemplates?: string[]; // Template IDs to suggest
  alternativeReason?: string;
  confidence: 'high' | 'medium' | 'low' | 'unclear';
}

// Check if prompt matches a pre-built template
function findMatchingTemplate(prompt: string): PreBuiltTemplate | undefined {
  const lower = prompt.toLowerCase();
  
  // Keywords to template mapping
  const patterns: [RegExp, string][] = [
    [/text\s*(my\s*)?(mom|mother|mum)/i, 'text-mom'],
    [/birthday\s*(reminder|alert|notification)/i, 'birthday-reminder'],
    [/(anyone|someone).*(birthday|bday).*today/i, 'birthday-reminder'],
    [/(birthday|bday).*(today|check|notify)/i, 'birthday-reminder'],
    [/(google\s*sheet|spreadsheet).*(birthday|bday)/i, 'birthday-reminder'],
    [/(birthday|bday).*(google\s*sheet|spreadsheet)/i, 'birthday-reminder'],
    [/(spending|money)\s*(roast|summary|review)/i, 'spending-roast'],
    [/(sf|san francisco)\s*(tech|twitter)\s*(drama|gossip)/i, 'sf-tech-drama'],
    [/(twitter|x)\s*(drama|gossip)/i, 'sf-tech-drama'],
    [/(what\s*to\s*wear|outfit|clothes)\s*(today|suggestion)/i, 'what-to-wear'],
    [/(weather|dress).*morning/i, 'what-to-wear'],
    // Stock price monitoring
    [/stock\s*(price|alert|notification|watch|monitor)/i, 'stock-price-alert'],
    [/(check|monitor|watch|track).*(stock|share|price).*(alert|notify|tell)/i, 'stock-price-alert'],
    [/(alert|notify|tell).*when.*(stock|share|price)/i, 'stock-price-alert'],
    [/(googl|goog|aapl|tsla|msft|amzn|nvda|meta).*\$([\d,]+)/i, 'stock-price-alert'], // Stock symbol + price
    [/\$[\d,]+.*(googl|goog|aapl|tsla|msft|amzn|nvda|meta)/i, 'stock-price-alert'], // Price + stock symbol
    [/(drops?|falls?|rises?|above|below).*\$([\d,]+)/i, 'stock-price-alert'], // Price threshold language
  ];
  
  for (const [pattern, templateId] of patterns) {
    if (pattern.test(lower)) {
      return PREBUILT_TEMPLATES.find(t => t.id === templateId);
    }
  }
  
  return undefined;
}

// Get available template names for suggestions
function getAvailableTemplates(): { id: string; name: string; description: string; icon: string }[] {
  return PREBUILT_TEMPLATES.map(t => ({
    id: t.id,
    name: t.name,
    description: t.description,
    icon: t.icon || '✨',
  }));
}

// Use AI to analyze prompt and generate workflow
// Handles unclear prompts, adversarial inputs, and infeasible requests
async function analyzeWithAI(prompt: string, userEmail?: string): Promise<AgentResponse> {
  const anthropic = new Anthropic();
  
  // Build the agent prompt using the same system as desktop
  const architectPrompt = buildAgentPrompt('architect', {
    userName: userEmail?.split('@')[0] || 'User',
    workspaceName: 'Mobile',
    workspaceId: '',
  });
  
  const availableTemplates = getAvailableTemplates();
  
  const systemPrompt = `${architectPrompt}

## MOBILE ANALYSIS MODE

You're analyzing a natural language request from the mobile app. Your job is to CAREFULLY understand the user's intent before designing anything.

## CRITICAL: HANDLE UNCLEAR OR BAD INPUTS

Users may submit:
- Unclear/vague requests ("do something cool", "help me")
- Nonsense or adversarial inputs ("asdfghjkl", "hack the mainframe", inappropriate content)
- Requests that are technically infeasible ("predict lottery numbers", "read minds")
- Requests needing unavailable integrations

## CONFIDENCE ASSESSMENT

Rate your confidence in understanding the user's intent:
- "high": Clear, actionable automation request
- "medium": Mostly clear but could use more detail
- "low": Vague or ambiguous, need clarification
- "unclear": Can't understand intent, or appears to be nonsense/adversarial

## DECISION TREE

1. If confidence is "unclear":
   - Set needsClarification: true
   - Ask a friendly clarifying question
   - Suggest 2-3 relevant templates they might want

2. If confidence is "low":
   - Set needsClarification: true  
   - Ask ONE specific clarifying question with options
   - Provide default prophecyPreview as placeholder

3. If request is INFEASIBLE (impossible, requires unavailable features):
   - Set suggestAlternatives: true
   - Explain why briefly and kindly
   - Suggest 2-3 related templates that ARE possible

4. If confidence is "medium" or "high":
   - Proceed with normal prompt/workflow design
   - Use clarifyingOptions for any ambiguities within prompts

## AVAILABLE PRE-BUILT TEMPLATES
${availableTemplates.map(t => `- ${t.id}: "${t.name}" - ${t.description}`).join('\n')}

## 🚨 PRIORITIZE PLATFORM FEATURES FIRST!

**ALWAYS prioritize built-in features over integrations:**

### Built-In Features (NO Integration Needed!):
1. **📧 Email** - Fully native, no setup needed
2. **🤖 AI/LLM** - Content generation, analysis, summaries - fully native
3. **🎨 Image Generation** - AI image creation - fully native
4. **📱 IN-APP NOTIFICATIONS (push)** - Fully native, use "notify" step

### External Integrations (Require Setup):
- SMS requires integration (Twilio)
- Social media posting requires integration
- External APIs (Stripe, Slack, etc.) require integration

**Priority Order:**
1. **FIRST:** Use built-in features (email, AI, image generation, push notifications)
2. **SECOND:** Check if user already has the integration configured
3. **THIRD:** Only suggest creating new integration if it's not built-in and user doesn't have it

## RULES FOR VALID REQUESTS
1. Keep prompts SIMPLE: 2-4 prompts maximum
2. **Email is NATIVE: No integration needed** - Always use built-in email
3. **AI content generation is NATIVE: No integration needed** - Always use built-in AI
4. **Image generation is NATIVE: No integration needed** - Always use built-in image generation
5. **IN-APP NOTIFICATIONS (push) are NATIVE: No integration needed** - use "notify" step
6. SMS requires integration (Twilio) - Only suggest if specifically requested
7. Social media posting requires integration - Only suggest if specifically requested
8. When AI generates content, include ai_tone prompt
9. Generate SHORT, friendly names (3-5 words)
10. **Expose users to built-in features** - Don't let them miss out on email, AI, and image generation!

## NOTIFICATION/DELIVERY CAPABILITIES (CRITICAL!)
The Prophet CAN do:
- ✅ IN-APP NOTIFICATIONS (push): Fully supported, no setup needed! Use step type "notify" with channel "push"
- ✅ EMAIL: Fully supported, no setup needed
- ✅ SLACK: Supported with Slack integration

Do NOT tell users we can't do in-app notifications - WE CAN! It's a core feature.

## CRITICAL: DATA SOURCES

If the prophecy needs DATA from somewhere (birthdays, contacts, transactions, calendar events, etc.),
you MUST ask where that data should come from using a "data_source" prompt type.

NEVER assume the data source. ALWAYS ask explicitly.

Common data types that need sources:
- "birthdays" - Where to get birthday info? (Facebook, Google Contacts, iPhone, Manual)
- "contacts" - Where to get contact info? (Google, iPhone, Manual)
- "transactions" - Where to get spending data? (Bank via Plaid, CSV upload, Manual)
- "calendar_events" - Which calendar? (Google Calendar, Apple Calendar, Outlook)
- "social_posts" - Which platform? (Twitter/X, Reddit, RSS Feed)
- "weather" - Which location? (Device GPS, Manual city entry)
- "stocks" - Which stocks? (Manual symbols, Portfolio integration)

For each dataType, use these pre-configured options - DO NOT invent new ones:

birthdays: google-sheets, facebook, google-contacts, apple-contacts, manual
contacts: google-contacts, apple-contacts, manual
transactions: plaid, csv, manual  
calendar_events: google-calendar, apple-calendar, outlook
social_posts: twitter, reddit, rss
weather: location-auto, location-manual
stocks: symbols, portfolio
spreadsheet_data: google-sheets, csv, manual

## PROMPT TYPES
- email: Email address input
- phone: Phone number input  
- text: Free text input
- select: Single choice from options
- schedule: Schedule selection
- ai_tone: Tone selection for AI-generated content
- delivery_channels: Multi-select for delivery methods
- data_source: Where data comes from (CRITICAL - use for any prophecy needing external data)

## RESPONSE FORMAT (JSON only):
{
  "confidence": "high|medium|low|unclear",
  
  // For unclear/low confidence - ask for clarification
  "needsClarification": true|false,
  "clarifyingQuestion": "What would you like The Prophet to help with?",
  "clarifyingOptions": [
    {"value": "option1", "label": "Send me reminders"},
    {"value": "option2", "label": "Monitor something"},
    {"value": "option3", "label": "Generate content"}
  ],
  
  // For infeasible requests - suggest alternatives
  "suggestAlternatives": true|false,
  "alternativeReason": "Brief, friendly explanation of why this isn't possible",
  "alternativeTemplates": ["template-id-1", "template-id-2"],
  
  // Standard response (even if partial for low confidence)
  "prompts": [
    // Example: data_source prompt for birthdays
    {
      "id": "birthday_source",
      "type": "data_source",
      "label": "Where should I get birthday information?",
      "required": true,
      "dataType": "birthdays"
      // dataSourceOptions will be filled in by the server from COMMON_DATA_SOURCES
    },
    // Other prompts...
  ],
  "prophecyPreview": {
    "name": "Short Name",
    "description": "Description",
    "icon": "emoji",
    "sfSymbol": "symbol.name",
    "schedule": "schedule description",
    "requiresIntegration": "integration|null"
  },
  "prophecySteps": [...],
  "unsupportedReason": "null or reason"
}`;

  const userMessage = `User request: "${prompt}"

${userEmail ? `User's email: ${userEmail}` : 'Email unknown'}

FIRST: Assess your confidence in understanding this request.
THEN: Either ask for clarification, suggest alternatives, or design the prophecy.

Remember: Be friendly and helpful, never dismissive. If you can't do exactly what they want, guide them to something they CAN do.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [
        { role: 'user', content: userMessage }
      ],
      system: systemPrompt,
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      throw new Error('No text response from AI');
    }
    
    // Parse JSON from response (strip any markdown)
    let jsonStr = textBlock.text.trim();
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```json?\n?/, '').replace(/\n?```$/, '');
    }
    
    const parsed = JSON.parse(jsonStr);
    
    // Ensure required fields
    if (!parsed.confidence) {
      parsed.confidence = 'medium';
    }
    
    // Ensure icon is set
    if (parsed.prophecyPreview && !parsed.prophecyPreview.icon) {
      parsed.prophecyPreview.icon = getDefaultIcon(parsed.prophecyPreview.name || prompt);
    }
    
    // Ensure prophecyPreview exists even for unclear requests
    if (!parsed.prophecyPreview) {
      parsed.prophecyPreview = {
        name: 'New Automation',
        description: 'Tell us more about what you\'d like to automate',
        icon: '✨',
        sfSymbol: 'wand.and.stars',
      };
    }
    
    // Ensure prompts array exists
    if (!parsed.prompts) {
      parsed.prompts = [];
    }
    
    // CRITICAL: Populate dataSourceOptions for data_source prompts
    // The AI only specifies the dataType, we fill in the actual options from our registry
    parsed.prompts = parsed.prompts.map((prompt: GeneratedPrompt) => {
      if (prompt.type === 'data_source' && prompt.dataType) {
        return {
          ...prompt,
          dataSourceOptions: getDataSourcesForType(prompt.dataType),
        };
      }
      return prompt;
    });
    
    return parsed;
  } catch (error) {
    console.error('AI analysis failed:', error);
    // Return a helpful fallback that asks for clarification
    return {
      confidence: 'unclear',
      needsClarification: true,
      clarifyingQuestion: 'I\'d love to help! What kind of automation are you looking for?',
      clarifyingOptions: [
        { value: 'reminders', label: '⏰ Send me reminders or alerts' },
        { value: 'messages', label: '💬 Send messages to someone' },
        { value: 'info', label: '📊 Get information regularly' },
        { value: 'other', label: '✨ Something else' },
      ],
      suggestAlternatives: true,
      alternativeTemplates: ['text-mom', 'birthday-reminder', 'what-to-wear'],
      alternativeReason: 'Here are some popular automations to get you started:',
      prompts: [],
      prophecyPreview: {
        name: 'New Automation',
        description: 'Let\'s figure out what you\'d like to create',
        icon: '✨',
        sfSymbol: 'wand.and.stars',
      },
    };
  }
}

/**
 * POST /api/mobile/prophecies/from-prompt
 * 
 * Analyzes a natural language prompt and returns smart prompts for the user.
 * Can match to pre-built templates or generate AI-powered workflow.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { prompt } = promptSchema.parse(body);

    // Get user info for pre-filling
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { email: true },
    });

    // First, check if this matches a pre-built template
    const matchedTemplate = findMatchingTemplate(prompt);
    
    if (matchedTemplate) {
      // Return template-based response with pre-fill
      const prompts: GeneratedPrompt[] = matchedTemplate.prompts.map(p => ({
        id: p.id,
        type: p.type as GeneratedPrompt['type'],
        label: p.label,
        placeholder: p.placeholder,
        required: p.required,
        defaultValue: p.type === 'email' && user?.email 
          ? user.email 
          : p.defaultValue,
        options: p.options?.map(o => ({ value: o.value, label: o.label })),
      }));
      
      return NextResponse.json({
        matchedTemplateId: matchedTemplate.id,
        matchedTemplateName: matchedTemplate.name,
        suggestion: `This sounds like "${matchedTemplate.name}" - want to use that?`,
        prompts,
        prophecyPreview: {
          name: matchedTemplate.name,
          description: matchedTemplate.description,
          icon: matchedTemplate.icon || getDefaultIcon(matchedTemplate.name),
          sfSymbol: matchedTemplate.workflow.steps[0]?.type === 'send_sms' 
            ? 'message.fill' 
            : 'envelope.fill',
          schedule: matchedTemplate.workflow.scheduleDefault,
        },
      });
    }

    // No template match - use AI to analyze
    const aiResponse = await analyzeWithAI(prompt, user?.email || undefined);
    
    // Handle unclear requests - ask for clarification
    if (aiResponse.needsClarification || aiResponse.confidence === 'unclear' || aiResponse.confidence === 'low') {
      // Build template suggestions if available
      const suggestedTemplates = aiResponse.alternativeTemplates
        ?.map(id => PREBUILT_TEMPLATES.find(t => t.id === id))
        .filter(Boolean)
        .map(t => ({
          id: t!.id,
          name: t!.name,
          description: t!.description,
          icon: t!.icon || getDefaultIcon(t!.name),
        })) || [];
      
      return NextResponse.json({
        needsClarification: true,
        confidence: aiResponse.confidence,
        clarifyingQuestion: aiResponse.clarifyingQuestion || 'Could you tell me more about what you\'d like to automate?',
        clarifyingOptions: aiResponse.clarifyingOptions,
        suggestedTemplates,
        // Include partial prophecy preview for context
        prophecyPreview: {
          ...aiResponse.prophecyPreview,
          icon: aiResponse.prophecyPreview?.icon || '✨',
        },
      });
    }
    
    // Handle infeasible requests - suggest alternatives
    if (aiResponse.suggestAlternatives) {
      const suggestedTemplates = aiResponse.alternativeTemplates
        ?.map(id => PREBUILT_TEMPLATES.find(t => t.id === id))
        .filter(Boolean)
        .map(t => ({
          id: t!.id,
          name: t!.name,
          description: t!.description,
          icon: t!.icon || getDefaultIcon(t!.name),
        })) || [];
      
      return NextResponse.json({
        suggestAlternatives: true,
        alternativeReason: aiResponse.alternativeReason || 'This isn\'t something we can automate yet, but here are some ideas:',
        suggestedTemplates,
        prophecyPreview: aiResponse.prophecyPreview,
      });
    }
    
    // Check if AI says it's too complex
    if (aiResponse.unsupportedReason) {
      // Still suggest alternatives instead of just saying no
      const suggestedTemplates = PREBUILT_TEMPLATES.slice(0, 3).map(t => ({
        id: t.id,
        name: t.name,
        description: t.description,
        icon: t.icon || getDefaultIcon(t.name),
      }));
      
      return NextResponse.json({
        unsupported: true,
        reason: aiResponse.unsupportedReason,
        suggestAlternatives: true,
        suggestedTemplates,
        desktopHint: 'For complex automations, try the desktop app.',
      });
    }

    // Pre-fill email if we know it
    const promptsWithEmail = aiResponse.prompts.map(p => ({
      ...p,
      defaultValue: p.type === 'email' && user?.email && !p.defaultValue
        ? user.email
        : p.defaultValue,
    }));

    // Ensure icon is set (fallback if AI didn't provide one)
    const prophecyPreview = {
      ...aiResponse.prophecyPreview,
      icon: aiResponse.prophecyPreview.icon || getDefaultIcon(aiResponse.prophecyPreview.name),
    };

    return NextResponse.json({
      confidence: aiResponse.confidence || 'high',
      prompts: promptsWithEmail,
      prophecyPreview,
      prophecySteps: aiResponse.prophecySteps,
      requiresIntegration: aiResponse.prophecyPreview.requiresIntegration,
    });
  } catch (error) {
    console.error('Error analyzing prompt:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid prompt format' },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}


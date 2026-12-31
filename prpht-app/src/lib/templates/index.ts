/**
 * Pre-Built Prophecy Templates
 * 
 * These are hardcoded, pre-tested templates that ship with the app.
 * They are NOT AI-generated at runtime - the workflows are static.
 * Only user-specific values are collected.
 */

export interface TemplatePrompt {
  id: string;
  type: 
    | 'email' 
    | 'phone' 
    | 'text' 
    | 'select' 
    | 'schedule' 
    | 'delivery_channels' 
    | 'ai_tone' 
    | 'data_source' 
    | 'time'
    // New specialized input types
    | 'city'        // City picker with suggestions
    | 'location'    // Location/city picker (alias)
    | 'address'     // Multi-line address input
    | 'date'        // Date picker
    | 'datetime'    // Date + time picker
    | 'number'      // Numeric input
    | 'currency'    // Currency/price input with $ prefix
    | 'price';      // Price input (alias for currency)
  label: string;
  placeholder?: string;
  required: boolean;
  defaultValue?: string;
  options?: { value: string; label: string }[]; // For select type
  // AI tone customization fields
  toneOptions?: { value: string; label: string; emoji: string }[];
  allowExamples?: boolean;
  examplesPlaceholder?: string;
  // Data source fields
  dataType?: string; // e.g., 'birthdays', 'contacts', 'transactions'
  // Conditional display - only show this prompt if condition is met
  showIf?: {
    promptId: string; // The prompt ID to check
    contains: string; // The value must contain this string (for multi-select like delivery_channels)
  };
}

// Standard delivery channel options (used by delivery_channels type)
export const DELIVERY_CHANNEL_OPTIONS = [
  { value: 'push', label: 'In-App Notification', icon: 'bell.fill', requiresIntegration: false },
  { value: 'email', label: 'Email', icon: 'envelope.fill', requiresIntegration: false },
  { value: 'sms', label: 'Text Message', icon: 'message.fill', requiresIntegration: true, integrationHint: 'Requires SMS service (Twilio, etc.)' },
];

export interface PreBuiltTemplate {
  id: string;
  name: string;
  description: string;
  category: 'social' | 'money' | 'entertainment' | 'daily' | 'petty';
  icon?: string; // Emoji icon
  sfSymbol: string;
  viralAngle: string;
  
  // What the user needs to provide
  prompts: TemplatePrompt[];
  
  // Pre-built workflow (not AI-generated)
  workflow: {
    triggerType: 'schedule' | 'event';
    scheduleDefault?: string; // Cron expression or human-readable
    steps: {
      type: string;
      config: Record<string, unknown>;
    }[];
  };
}

// ============================================
// PRE-BUILT TEMPLATES
// ============================================

export const PREBUILT_TEMPLATES: PreBuiltTemplate[] = [
  // SOCIAL
  {
    id: 'text-mom',
    name: 'Text Mom So She Doesn\'t Worry',
    description: 'Auto-sends a "Hey mom, doing good!" text every few days',
    category: 'social',
    icon: '💕',
    sfSymbol: 'message.fill',
    viralAngle: 'Funny, relatable, shareable meme potential',
    prompts: [
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How to send it?',
        required: true,
        defaultValue: 'sms',
      },
      {
        id: 'phone',
        type: 'phone',
        label: 'Mom\'s phone number',
        placeholder: '+1 555 123 4567',
        required: false,
        showIf: {
          promptId: 'delivery_channels',
          contains: 'sms',
        },
      },
      {
        id: 'email',
        type: 'email',
        label: 'Mom\'s email address',
        placeholder: 'mom@example.com',
        required: false,
        showIf: {
          promptId: 'delivery_channels',
          contains: 'email',
        },
      },
      {
        id: 'frequency',
        type: 'select',
        label: 'How often?',
        required: true,
        defaultValue: '3',
        options: [
          { value: '2', label: 'Every 2 days' },
          { value: '3', label: 'Every 3 days' },
          { value: '5', label: 'Every 5 days' },
          { value: '7', label: 'Once a week' },
        ],
      },
      {
        id: 'ai_tone',
        type: 'ai_tone',
        label: 'How should I sound?',
        required: false,
        defaultValue: 'loving',
        toneOptions: [
          { value: 'loving', label: 'Loving & Sweet', emoji: '💕' },
          { value: 'casual', label: 'Casual & Chill', emoji: '😊' },
          { value: 'funny', label: 'Funny & Playful', emoji: '😄' },
          { value: 'formal', label: 'Respectful & Formal', emoji: '🙏' },
        ],
        allowExamples: true,
        examplesPlaceholder: 'e.g. "Hey mama bear!" or "Love you tons!"',
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'every 3 days at random time 9am-8pm',
      steps: [
        {
          type: 'send_sms',
          config: {
            phoneVar: 'phone',    // Phone number for SMS
            emailVar: 'email',    // Email address for email channel
            channelVar: 'delivery_channels',
            messagePool: [
              'Hey mom! Just checking in. All good here! 💕',
              'Hi mom, hope you\'re having a great day! Miss you!',
              'Hey! Everything\'s going well. Love you! ❤️',
              'Just wanted to say hi! How are you doing?',
              'Thinking of you today! Hope all is well 💕',
            ],
          },
        },
      ],
    },
  },
  
  {
    id: 'birthday-reminder',
    name: 'Never Forget a Birthday Again',
    description: 'Checks daily for birthdays and sends you a reminder with a suggested message',
    category: 'social',
    icon: '🎂',
    sfSymbol: 'gift.fill',
    viralAngle: 'Everyone has forgotten someone important',
    prompts: [
      {
        id: 'birthday_source',
        type: 'data_source',
        label: 'Where should I get birthday information?',
        required: true,
        dataType: 'birthdays',
        defaultValue: 'manual', // Default to manual entry - safest option, no integration required
      },
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I notify you?',
        required: true,
        defaultValue: 'push', // Default to just push - user can add email if they want
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: { promptId: 'delivery_channels', contains: 'email' }, // Only show if email selected
      },
      {
        id: 'reminder_time',
        type: 'time',
        label: 'What time should I check each day?',
        required: true,
        defaultValue: '08:00',
        placeholder: 'Select time',
      },
      {
        id: 'ai_tone',
        type: 'ai_tone',
        label: 'Birthday message style',
        required: false,
        defaultValue: 'warm',
        toneOptions: [
          { value: 'warm', label: 'Warm & Heartfelt', emoji: '🎂' },
          { value: 'funny', label: 'Funny & Light', emoji: '🎉' },
          { value: 'professional', label: 'Professional', emoji: '🤝' },
          { value: 'short', label: 'Short & Sweet', emoji: '✨' },
        ],
        allowExamples: true,
        examplesPlaceholder: 'e.g. "Wishing you the happiest birthday!"',
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'Daily at 8am', // Will be overridden by user's reminder_time
      steps: [
        {
          type: 'check_birthdays',
          config: { sourceVar: 'birthday_source' },
        },
        {
          type: 'generate_message',
          config: { type: 'birthday_wish', toneVar: 'ai_tone' },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '🎂 Birthday Alert!',
          },
        },
      ],
    },
  },
  
  // MONEY
  {
    id: 'spending-roast',
    name: 'Spending Roast',
    description: 'Weekly summary of spending with AI commentary',
    category: 'money',
    icon: '🔥',
    sfSymbol: 'creditcard.fill',
    viralAngle: 'Self-deprecating humor about bad spending habits',
    prompts: [
      {
        id: 'transaction_source',
        type: 'data_source',
        label: 'Where should I get your spending data?',
        required: true,
        dataType: 'transactions',
        defaultValue: 'manual', // Default to manual - no bank integration required
      },
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I deliver your roast?',
        required: true,
        defaultValue: 'push',
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: { promptId: 'delivery_channels', contains: 'email' },
      },
      {
        id: 'schedule',
        type: 'select',
        label: 'When should I roast you?',
        required: true,
        defaultValue: 'sunday_9am',
        options: [
          { value: 'sunday_9am', label: 'Sunday mornings (9am)' },
          { value: 'friday_5pm', label: 'Friday evenings (5pm)' },
          { value: 'monday_8am', label: 'Monday mornings (8am)' },
          { value: 'on_demand', label: 'On demand only (manual)' },
        ],
      },
      {
        id: 'ai_tone',
        type: 'ai_tone',
        label: 'How brutal should I be?',
        required: false,
        defaultValue: 'roast',
        toneOptions: [
          { value: 'roast', label: 'Full Roast Mode 🔥', emoji: '🔥' },
          { value: 'gentle', label: 'Gentle Teasing', emoji: '😏' },
          { value: 'supportive', label: 'Supportive Coach', emoji: '💪' },
          { value: 'savage', label: 'Absolutely Savage', emoji: '💀' },
        ],
        allowExamples: true,
        examplesPlaceholder: 'e.g. "Roast me like Gordon Ramsay"',
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'Sundays at 9am',
      steps: [
        {
          type: 'aggregate_spending',
          config: { sourceVar: 'transaction_source', period: 'week' },
        },
        {
          type: 'ai_commentary',
          config: { style: 'roast', toneVar: 'ai_tone' },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '💸 Your Weekly Spending Roast',
          },
        },
      ],
    },
  },
  
  // ENTERTAINMENT
  {
    id: 'sf-tech-drama',
    name: 'SF Tech Twitter Drama',
    description: 'Daily digest of the hottest tech Twitter takes',
    category: 'entertainment',
    icon: '🐦',
    sfSymbol: 'bubble.left.and.bubble.right.fill',
    viralAngle: 'Stay informed on tech world drama',
    prompts: [
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I deliver the drama?',
        required: true,
        defaultValue: 'push',
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: { promptId: 'delivery_channels', contains: 'email' },
      },
      {
        id: 'schedule',
        type: 'select',
        label: 'When do you want the drama?',
        required: true,
        defaultValue: '18:00',
        options: [
          { value: '08:00', label: 'Morning (8am)' },
          { value: '12:00', label: 'Noon (12pm)' },
          { value: '18:00', label: 'Evening (6pm)' },
          { value: '21:00', label: 'Night (9pm)' },
          { value: 'on_demand', label: 'On demand only (manual)' },
        ],
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'Daily at 6pm',
      steps: [
        {
          type: 'scrape_twitter',
          config: {
            query: 'SF tech drama OR startup drama OR VC drama',
            minEngagement: 100,
          },
        },
        {
          type: 'ai_summarize',
          config: { style: 'digest', maxItems: 5 },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '🔥 Today\'s SF Tech Drama',
          },
        },
      ],
    },
  },
  
  // DAILY
  {
    id: 'what-to-wear',
    name: 'What to Wear Today',
    description: 'Every morning, get outfit suggestions based on weather',
    category: 'daily',
    icon: '👕',
    sfSymbol: 'cloud.sun.fill',
    viralAngle: 'Never be under/over-dressed again',
    prompts: [
      {
        id: 'location_source',
        type: 'data_source',
        label: 'How should I know your location?',
        required: true,
        dataType: 'weather',
        defaultValue: 'location-auto', // Default to auto-detect - easiest for users
        // Note: When user selects "manual", the data_source's manualEntryConfig 
        // provides the city field - no need for a separate location prompt
      },
      {
        id: 'style',
        type: 'select',
        label: 'What is your preferred style?',
        required: true,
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
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I send suggestions?',
        required: true,
        defaultValue: 'push',
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: { promptId: 'delivery_channels', contains: 'email' },
      },
      {
        id: 'schedule',
        type: 'select',
        label: 'What time should I send this?',
        required: true,
        defaultValue: '07:00',
        options: [
          { value: '06:00', label: 'Early morning (6am)' },
          { value: '07:00', label: 'Morning (7am)' },
          { value: '08:00', label: 'Mid-morning (8am)' },
          { value: '09:00', label: 'Late morning (9am)' },
          { value: 'on_demand', label: 'On demand only (manual)' },
        ],
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'Daily at 7am',
      steps: [
        {
          type: 'get_weather',
          config: { locationSourceVar: 'location_source' },
        },
        {
          type: 'ai_analysis',
          config: { 
            goal: 'Based on the weather data provided, suggest an outfit matching the user\'s preferred style. Return 3-4 clothing items with emojis. The user\'s style preference is: {{style}}',
            contextKeys: ['Get Weather'],
            styleVar: 'style' 
          },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '👔 What to Wear Today',
          },
        },
      ],
    },
  },
  
  // MONEY - Stock Alerts
  {
    id: 'stock-price-alert',
    name: 'Stock Price Alert',
    description: 'Monitor a stock and get notified when price crosses your threshold',
    category: 'money',
    icon: '📈',
    sfSymbol: 'chart.line.uptrend.xyaxis',
    viralAngle: 'Never miss a buying/selling opportunity',
    prompts: [
      {
        id: 'stock_symbol',
        type: 'text',
        label: 'Which stock?',
        placeholder: 'GOOGL, AAPL, TSLA...',
        required: true,
      },
      {
        id: 'alert_type',
        type: 'select',
        label: 'Alert when price...',
        required: true,
        defaultValue: 'drops_below',
        options: [
          { value: 'drops_below', label: 'Drops below a price' },
          { value: 'rises_above', label: 'Rises above a price' },
          { value: 'any_change', label: 'Changes significantly (5%+)' },
        ],
      },
      {
        id: 'target_price',
        type: 'currency',
        label: 'Target price (USD)',
        placeholder: '150.00',
        required: false, // Not required for 'any_change'
        showIf: { promptId: 'alert_type', contains: 'drops_below' },
      },
      {
        id: 'target_price_above',
        type: 'currency',
        label: 'Target price (USD)',
        placeholder: '200.00',
        required: false,
        showIf: { promptId: 'alert_type', contains: 'rises_above' },
      },
      {
        id: 'check_frequency',
        type: 'select',
        label: 'How often should I check?',
        required: true,
        defaultValue: 'hourly',
        options: [
          { value: 'hourly', label: 'Every hour (market hours)' },
          { value: 'every_15m', label: 'Every 15 minutes' },
          { value: 'every_30m', label: 'Every 30 minutes' },
          { value: 'daily', label: 'Once daily (market close)' },
        ],
      },
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I alert you?',
        required: true,
        defaultValue: 'push',
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: { promptId: 'delivery_channels', contains: 'email' },
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'Hourly (9am-4pm ET, weekdays)',
      steps: [
        {
          type: 'get_stock_price',
          config: { symbolVar: 'stock_symbol' },
        },
        {
          type: 'check_condition',
          config: { 
            conditionVar: 'alert_type',
            targetPriceVar: 'target_price',
            targetPriceAboveVar: 'target_price_above',
          },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '📈 Stock Alert: {{stock_symbol}}',
            conditional: true, // Only runs if condition is met
          },
        },
      ],
    },
  },
  
  // PETTY
  
  // DAILY - Customizable Daily Content
  {
    id: 'daily-dose',
    name: 'Daily Dose of Anything',
    description: 'Get a personalized daily brief on ANY topic you care about',
    category: 'daily',
    icon: '💊',
    sfSymbol: 'pill.fill',
    viralAngle: 'Start with one topic, realize you can do this for ANYTHING',
    prompts: [
      {
        id: 'topic',
        type: 'text',
        label: 'What topic do you want your daily dose about?',
        placeholder: 'e.g. AI news, fitness, stoicism, crypto, cooking, history...',
        required: true,
      },
      {
        id: 'tone',
        type: 'select',
        label: 'What vibe should it have?',
        required: true,
        defaultValue: 'casual',
        options: [
          { value: 'casual', label: '😎 Casual & Fun' },
          { value: 'professional', label: '💼 Professional & Concise' },
          { value: 'nerdy', label: '🤓 Deep & Nerdy' },
          { value: 'motivational', label: '🔥 Motivational & Inspiring' },
          { value: 'eli5', label: '👶 Explain Like I\'m 5' },
        ],
      },
      {
        id: 'format',
        type: 'select',
        label: 'What format works best for you?',
        required: true,
        defaultValue: 'trio',
        options: [
          { value: 'trio', label: '📰 The Trio: 1 news + 1 fact + 1 tip' },
          { value: 'single', label: '💡 One Thing: Single deep insight' },
          { value: 'quiz', label: '❓ Daily Quiz: Learn through questions' },
          { value: 'random', label: '🎲 Random Fact: Surprise me!' },
        ],
      },
      {
        id: 'schedule',
        type: 'select',
        label: 'When should I send your daily dose?',
        required: true,
        defaultValue: '08:00',
        options: [
          { value: '06:00', label: 'Early morning (6am)' },
          { value: '07:00', label: 'Morning (7am)' },
          { value: '08:00', label: 'Mid-morning (8am)' },
          { value: '12:00', label: 'Noon (12pm)' },
          { value: '18:00', label: 'Evening (6pm)' },
          { value: 'on_demand', label: 'On demand only (manual)' },
        ],
      },
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I deliver it?',
        required: true,
        defaultValue: 'push',
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: {
          promptId: 'delivery_channels',
          contains: 'email',
        },
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'daily at 8am',
      steps: [
        {
          type: 'ai_analysis',
          config: {
            goal: 'Generate a {{format}} style daily brief about {{topic}} in a {{tone}} tone. If format is "trio", include: 1) One recent news/development, 2) One interesting fact, 3) One actionable tip. If "single", provide one deep insight. If "quiz", create a fun trivia question with answer. If "random", share a surprising fact. Keep it concise and engaging.',
            contextKeys: [],
          },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '💊 Your Daily Dose of {{topic}}',
          },
        },
      ],
    },
  },
  
  // DAILY - This Day in History
  {
    id: 'this-day-history',
    name: 'This Day in History',
    description: 'Daily fascinating events that happened on this exact date',
    category: 'daily',
    icon: '📜',
    sfSymbol: 'calendar.badge.clock',
    viralAngle: '"On this day..." is endlessly shareable',
    prompts: [
      {
        id: 'focus',
        type: 'select',
        label: 'What kind of history interests you?',
        required: true,
        defaultValue: 'general',
        options: [
          { value: 'general', label: '🌍 General History' },
          { value: 'tech', label: '💻 Tech & Science History' },
          { value: 'sports', label: '⚽ Sports History' },
          { value: 'music', label: '🎵 Music History' },
          { value: 'politics', label: '🏛️ Political History' },
          { value: 'weird', label: '🤪 Weird & Obscure History' },
        ],
      },
      {
        id: 'count',
        type: 'select',
        label: 'How many events per day?',
        required: true,
        defaultValue: '3',
        options: [
          { value: '1', label: 'Just 1 (quick read)' },
          { value: '3', label: '3 events (perfect balance)' },
          { value: '5', label: '5 events (history buff)' },
        ],
      },
      {
        id: 'schedule',
        type: 'select',
        label: 'When should I send this?',
        required: true,
        defaultValue: '07:30',
        options: [
          { value: '06:00', label: 'Early morning (6am)' },
          { value: '07:30', label: 'Morning (7:30am)' },
          { value: '08:00', label: 'Mid-morning (8am)' },
          { value: '12:00', label: 'Noon (12pm)' },
          { value: 'on_demand', label: 'On demand only (manual)' },
        ],
      },
      {
        id: 'delivery_channels',
        type: 'delivery_channels',
        label: 'How should I deliver it?',
        required: true,
        defaultValue: 'push',
      },
      {
        id: 'email',
        type: 'email',
        label: 'Your email address',
        placeholder: 'you@example.com',
        required: false,
        showIf: {
          promptId: 'delivery_channels',
          contains: 'email',
        },
      },
    ],
    workflow: {
      triggerType: 'schedule',
      scheduleDefault: 'daily at 7:30am',
      steps: [
        {
          type: 'ai_analysis',
          config: {
            goal: 'Generate {{count}} fascinating "On This Day" historical events for today\'s date, focused on {{focus}} history. For each event, include: the year, a brief engaging description (2-3 sentences), and why it matters. Make it feel like discovering hidden gems of history.',
            contextKeys: [],
          },
        },
        {
          type: 'notify',
          config: {
            channelsVar: 'delivery_channels',
            emailVar: 'email',
            subject: '📜 This Day in History',
          },
        },
      ],
    },
  },
];

// Helper to get template by ID
export function getTemplateById(id: string): PreBuiltTemplate | undefined {
  return PREBUILT_TEMPLATES.find(t => t.id === id);
}

// Helper to get templates by category
export function getTemplatesByCategory(category: PreBuiltTemplate['category']): PreBuiltTemplate[] {
  return PREBUILT_TEMPLATES.filter(t => t.category === category);
}


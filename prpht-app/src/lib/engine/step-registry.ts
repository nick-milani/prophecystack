/**
 * Step Type Registry
 * 
 * Central registry of COMMON step types in the ProphecyStack engine.
 * Each step type has a full schema defining:
 * - What inputs it needs (for dynamic form generation)
 * - What outputs it produces (for step chaining)
 * - Code template (for execution)
 * 
 * IMPORTANT: This registry is a CONVENIENCE LAYER, not a constraint!
 * 
 * - **Mobile**: Uses registry for simple, form-based workflow creation
 * - **Desktop**: Can use registry steps OR generate completely custom code
 * 
 * Desktop users can:
 * - Write any JavaScript/TypeScript code in steps
 * - Use any API, any logic, any data transformation
 * - The AI agents (Architect, Coder) generate custom code freely
 * 
 * The registry helps mobile provide guided forms for common use cases,
 * but desktop remains 100% unrestricted.
 */

// ============================================
// TYPE DEFINITIONS
// ============================================

export type StepCategory = 'data' | 'transform' | 'notify' | 'integrate' | 'logic' | 'ai';

export type InputType = 
  | 'string' 
  | 'number' 
  | 'email' 
  | 'phone' 
  | 'url' 
  | 'select' 
  | 'multiselect'
  | 'boolean' 
  | 'json'
  | 'cron'
  | 'datetime'
  | 'duration';

export interface InputOption {
  value: string;
  label: string;
  emoji?: string;
  description?: string;
}

export interface InputValidation {
  pattern?: string;        // Regex pattern
  min?: number;           // For numbers: min value, for strings: min length
  max?: number;           // For numbers: max value, for strings: max length
  minItems?: number;      // For multiselect
  maxItems?: number;      // For multiselect
}

export interface InputSchema {
  id: string;
  type: InputType;
  label: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  default?: unknown;
  options?: InputOption[];           // For select/multiselect types
  validation?: InputValidation;
  // Dynamic visibility - only show this input if condition is met
  showIf?: { 
    inputId: string; 
    equals?: unknown;          // Exact match
    contains?: string;         // For arrays/multiselect
    notEquals?: unknown;       // Inverse match
  };
  // For complex inputs that reference previous step outputs
  acceptsPreviousOutput?: boolean;
  previousOutputType?: string;   // Expected type from previous step
}

export interface OutputSchema {
  id: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description: string;
  example?: unknown;
}

export interface StepTypeSchema {
  id: string;
  name: string;
  description: string;
  category: StepCategory;
  icon: string;               // Emoji icon
  sfSymbol?: string;          // SF Symbol for iOS
  
  // What this step needs - used for dynamic form generation
  inputs: InputSchema[];
  
  // What this step produces - used for step chaining
  outputs: OutputSchema[];
  
  // Code template with {{input.xxx}} placeholders
  codeTemplate: string;
  
  // Can this step run with only defaults? (no user input needed)
  hasDefaults: boolean;
  
  // Does this step require a specific integration?
  requiresIntegration?: string;
  
  // Tags for searchability
  tags?: string[];

  /** Runtime language. Default 'javascript'. Use 'computer-use' for AI browser automation. */
  language?: 'javascript' | 'typescript' | 'computer-use';
}

// ============================================
// STEP TYPE REGISTRY
// ============================================

export const STEP_REGISTRY: StepTypeSchema[] = [
  // ============================================
  // DATA FETCHING
  // ============================================
  {
    id: 'fetch_stock_price',
    name: 'Get Stock Price',
    description: 'Fetches current price and daily change for a stock symbol',
    category: 'data',
    icon: '📈',
    sfSymbol: 'chart.line.uptrend.xyaxis',
    inputs: [
      {
        id: 'symbol',
        type: 'string',
        label: 'Stock Symbol',
        description: 'The ticker symbol (e.g., GOOGL, AAPL, TSLA)',
        placeholder: 'GOOGL',
        required: true,
        validation: {
          pattern: '^[A-Z]{1,5}$',
          max: 5,
        },
      },
    ],
    outputs: [
      { id: 'price', type: 'number', description: 'Current stock price in USD', example: 142.50 },
      { id: 'change', type: 'number', description: 'Price change from open', example: -2.30 },
      { id: 'changePercent', type: 'number', description: 'Percentage change from open', example: -1.59 },
      { id: 'high', type: 'number', description: 'Daily high price', example: 145.20 },
      { id: 'low', type: 'number', description: 'Daily low price', example: 141.80 },
      { id: 'volume', type: 'number', description: 'Trading volume', example: 12500000 },
    ],
    codeTemplate: `
// Fetch stock price for {{input.symbol}}
const symbol = "{{input.symbol}}";

const response = await fetch(\`https://api.polygon.io/v2/aggs/ticker/\${symbol}/prev?apiKey=\${env.POLYGON_API_KEY}\`);
const stockData = await response.json();

if (!stockData.results || stockData.results.length === 0) {
  throw new Error(\`No data found for symbol: \${symbol}\`);
}

const result = stockData.results[0];
const change = result.c - result.o;
const changePercent = (change / result.o) * 100;

return {
  price: result.c,
  change: parseFloat(change.toFixed(2)),
  changePercent: parseFloat(changePercent.toFixed(2)),
  high: result.h,
  low: result.l,
  volume: result.v,
  symbol,
  fetchedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['stock', 'finance', 'market', 'price', 'trading'],
  },

  {
    id: 'fetch_weather',
    name: 'Get Weather',
    description: 'Fetches current weather conditions for a location',
    category: 'data',
    icon: '🌤️',
    sfSymbol: 'cloud.sun.fill',
    inputs: [
      {
        id: 'location',
        type: 'string',
        label: 'Location',
        description: 'City name or zip code',
        placeholder: 'San Francisco',
        required: true,
      },
      {
        id: 'units',
        type: 'select',
        label: 'Temperature Units',
        required: false,
        default: 'imperial',
        options: [
          { value: 'imperial', label: 'Fahrenheit (°F)' },
          { value: 'metric', label: 'Celsius (°C)' },
        ],
      },
    ],
    outputs: [
      { id: 'temperature', type: 'number', description: 'Current temperature', example: 72 },
      { id: 'conditions', type: 'string', description: 'Weather conditions description', example: 'Partly cloudy' },
      { id: 'humidity', type: 'number', description: 'Humidity percentage', example: 65 },
      { id: 'high', type: 'number', description: 'Daily high temperature', example: 78 },
      { id: 'low', type: 'number', description: 'Daily low temperature', example: 62 },
      { id: 'precipitation', type: 'number', description: 'Chance of precipitation (%)', example: 10 },
    ],
    codeTemplate: `
// Fetch weather for {{input.location}}
const location = "{{input.location}}";
const units = "{{input.units}}";

const response = await fetch(
  \`https://api.openweathermap.org/data/2.5/weather?q=\${encodeURIComponent(location)}&units=\${units}&appid=\${env.OPENWEATHER_API_KEY}\`
);
const weatherData = await response.json();

if (weatherData.cod !== 200) {
  throw new Error(\`Weather API error: \${weatherData.message}\`);
}

return {
  temperature: Math.round(weatherData.main.temp),
  conditions: weatherData.weather[0].description,
  humidity: weatherData.main.humidity,
  high: Math.round(weatherData.main.temp_max),
  low: Math.round(weatherData.main.temp_min),
  precipitation: weatherData.rain?.['1h'] || 0,
  location,
  fetchedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['weather', 'forecast', 'temperature', 'location'],
  },

  {
    id: 'fetch_api',
    name: 'Fetch from API',
    description: 'Makes an HTTP request to any API endpoint',
    category: 'data',
    icon: '🌐',
    sfSymbol: 'network',
    inputs: [
      {
        id: 'url',
        type: 'url',
        label: 'API URL',
        description: 'Full URL of the API endpoint',
        placeholder: 'https://api.example.com/data',
        required: true,
      },
      {
        id: 'method',
        type: 'select',
        label: 'HTTP Method',
        required: false,
        default: 'GET',
        options: [
          { value: 'GET', label: 'GET' },
          { value: 'POST', label: 'POST' },
          { value: 'PUT', label: 'PUT' },
          { value: 'DELETE', label: 'DELETE' },
        ],
      },
      {
        id: 'headers',
        type: 'json',
        label: 'Headers',
        description: 'Optional HTTP headers (JSON object)',
        placeholder: '{"Authorization": "Bearer ..."}',
        required: false,
      },
      {
        id: 'body',
        type: 'json',
        label: 'Request Body',
        description: 'Request body for POST/PUT (JSON)',
        required: false,
        showIf: { inputId: 'method', notEquals: 'GET' },
      },
    ],
    outputs: [
      { id: 'data', type: 'object', description: 'API response data' },
      { id: 'status', type: 'number', description: 'HTTP status code', example: 200 },
    ],
    codeTemplate: `
// Fetch from API
const url = "{{input.url}}";
const method = "{{input.method}}";
const headers = {{input.headers}};
const body = {{input.body}};

const options = {
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
};

if (body && method !== 'GET') {
  options.body = JSON.stringify(body);
}

const response = await fetch(url, options);
const apiResponse = await response.json();

return {
  data: apiResponse,
  status: response.status,
  fetchedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['api', 'http', 'rest', 'fetch', 'request'],
  },

  // ============================================
  // LOGIC & CONDITIONS
  // ============================================
  {
    id: 'condition_check',
    name: 'Check Condition',
    description: 'Continues only if the specified condition is met',
    category: 'logic',
    icon: '🔀',
    sfSymbol: 'arrow.triangle.branch',
    inputs: [
      {
        id: 'leftValue',
        type: 'string',
        label: 'Value to check',
        description: 'Value from previous step (use {{stepName.output}})',
        placeholder: '{{stock.price}}',
        required: true,
        acceptsPreviousOutput: true,
      },
      {
        id: 'operator',
        type: 'select',
        label: 'Condition',
        required: true,
        options: [
          { value: '<', label: 'Less than' },
          { value: '<=', label: 'Less than or equal' },
          { value: '>', label: 'Greater than' },
          { value: '>=', label: 'Greater than or equal' },
          { value: '==', label: 'Equals' },
          { value: '!=', label: 'Not equals' },
          { value: 'contains', label: 'Contains' },
          { value: 'startsWith', label: 'Starts with' },
          { value: 'endsWith', label: 'Ends with' },
        ],
      },
      {
        id: 'rightValue',
        type: 'string',
        label: 'Compare to',
        description: 'Value to compare against',
        placeholder: '320',
        required: true,
      },
    ],
    outputs: [
      { id: 'passed', type: 'boolean', description: 'Whether the condition was met', example: true },
      { id: 'leftValue', type: 'string', description: 'The left value that was checked' },
      { id: 'rightValue', type: 'string', description: 'The right value compared against' },
    ],
    codeTemplate: `
// Check condition
const leftValue = {{input.leftValue}};
const operator = "{{input.operator}}";
const rightValue = {{input.rightValue}};

let passed = false;

switch (operator) {
  case '<': passed = Number(leftValue) < Number(rightValue); break;
  case '<=': passed = Number(leftValue) <= Number(rightValue); break;
  case '>': passed = Number(leftValue) > Number(rightValue); break;
  case '>=': passed = Number(leftValue) >= Number(rightValue); break;
  case '==': passed = leftValue == rightValue; break;
  case '!=': passed = leftValue != rightValue; break;
  case 'contains': passed = String(leftValue).includes(String(rightValue)); break;
  case 'startsWith': passed = String(leftValue).startsWith(String(rightValue)); break;
  case 'endsWith': passed = String(leftValue).endsWith(String(rightValue)); break;
}

if (!passed) {
  return { skip: true, reason: \`Condition not met: \${leftValue} \${operator} \${rightValue}\` };
}

return {
  passed: true,
  leftValue,
  rightValue,
  operator,
};
`.trim(),
    hasDefaults: false,
    tags: ['condition', 'if', 'branch', 'filter', 'gate'],
  },

  {
    id: 'transform_data',
    name: 'Transform Data',
    description: 'Transform or extract data from previous step output',
    category: 'logic',
    icon: '🔧',
    sfSymbol: 'wand.and.stars',
    inputs: [
      {
        id: 'expression',
        type: 'string',
        label: 'JavaScript Expression',
        description: 'Transform expression (use "input" for previous step data)',
        placeholder: 'input.items.map(i => i.name).join(", ")',
        required: true,
        acceptsPreviousOutput: true,
      },
    ],
    outputs: [
      { id: 'result', type: 'object', description: 'Transformed data' },
    ],
    codeTemplate: `
// Transform data
const stepInput = previousSteps[previousSteps.length - 1]?.data;

if (!stepInput) {
  throw new Error('No input data from previous step');
}

const result = eval(\`(() => { const input = stepInput; return {{input.expression}}; })()\`);

return {
  result,
  transformedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['transform', 'map', 'filter', 'extract', 'process'],
  },

  // ============================================
  // NOTIFICATIONS
  // ============================================
  {
    id: 'send_notification',
    name: 'Send Notification',
    description: 'Sends a notification via selected channels (push, email, SMS)',
    category: 'notify',
    icon: '🔔',
    sfSymbol: 'bell.fill',
    inputs: [
      {
        id: 'channels',
        type: 'multiselect',
        label: 'Notification channels',
        required: true,
        default: ['push'],
        options: [
          { value: 'push', label: 'Push Notification', emoji: '📱' },
          { value: 'email', label: 'Email', emoji: '📧' },
          { value: 'sms', label: 'SMS', emoji: '💬' },
        ],
      },
      {
        id: 'title',
        type: 'string',
        label: 'Title',
        placeholder: 'Alert: Stock Price Changed',
        required: true,
        default: '{{prophecy.name}}',
      },
      {
        id: 'message',
        type: 'string',
        label: 'Message',
        description: 'Notification message (can use {{stepName.output}} for data)',
        placeholder: 'GOOGL dropped to ${{stock.price}}',
        required: true,
        acceptsPreviousOutput: true,
      },
      {
        id: 'email',
        type: 'email',
        label: 'Email address',
        required: false,
        showIf: { inputId: 'channels', contains: 'email' },
      },
      {
        id: 'phone',
        type: 'phone',
        label: 'Phone number',
        placeholder: '+1 555 123 4567',
        required: false,
        showIf: { inputId: 'channels', contains: 'sms' },
      },
    ],
    outputs: [
      { id: 'sent', type: 'boolean', description: 'Whether notification was sent', example: true },
      { id: 'channelsNotified', type: 'array', description: 'List of channels notified' },
    ],
    codeTemplate: `
// Send notification
const channels = {{input.channels}};
const title = "{{input.title}}";
const message = "{{input.message}}";

const results = [];

for (const channel of channels) {
  try {
    switch (channel) {
      case 'push':
        await notify.push({ title, body: message, userId: context.userId });
        results.push({ channel: 'push', success: true });
        break;
        
      case 'email':
        const email = "{{input.email}}" || context.userEmail;
        await integrations.email.send({
          to: email,
          subject: title,
          html: \`<p>\${message}</p>\`,
        });
        results.push({ channel: 'email', success: true, to: email });
        break;
        
      case 'sms':
        const phone = "{{input.phone}}";
        await integrations.sms.send({ to: phone, message: \`\${title}: \${message}\` });
        results.push({ channel: 'sms', success: true, to: phone });
        break;
    }
  } catch (error) {
    results.push({ channel, success: false, error: error.message });
  }
}

return {
  sent: results.some(r => r.success),
  channelsNotified: results.filter(r => r.success).map(r => r.channel),
  results,
};
`.trim(),
    hasDefaults: true,
    tags: ['notification', 'alert', 'push', 'email', 'sms', 'notify'],
  },

  {
    id: 'send_email',
    name: 'Send Email',
    description: 'Sends an email to a recipient',
    category: 'notify',
    icon: '📧',
    sfSymbol: 'envelope.fill',
    inputs: [
      {
        id: 'to',
        type: 'email',
        label: 'To',
        placeholder: 'recipient@example.com',
        required: true,
      },
      {
        id: 'subject',
        type: 'string',
        label: 'Subject',
        placeholder: 'Prophecy Alert',
        required: true,
      },
      {
        id: 'body',
        type: 'string',
        label: 'Email Body',
        description: 'HTML content for email body',
        required: true,
        acceptsPreviousOutput: true,
      },
    ],
    outputs: [
      { id: 'sent', type: 'boolean', description: 'Whether email was sent', example: true },
      { id: 'messageId', type: 'string', description: 'Email message ID' },
    ],
    codeTemplate: `
// Send email
const to = "{{input.to}}";
const subject = "{{input.subject}}";
let body = "{{input.body}}";

// Use previous step output if body is empty
if (!body && previousSteps.length > 0) {
  const lastOutput = previousSteps[previousSteps.length - 1].data;
  body = typeof lastOutput === 'string' ? lastOutput : JSON.stringify(lastOutput, null, 2);
}

const result = await integrations.email.send({
  to,
  subject,
  html: body,
});

return {
  sent: true,
  to,
  subject,
  messageId: result.id,
  sentAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['email', 'send', 'mail', 'message'],
  },

  {
    id: 'send_sms',
    name: 'Send SMS',
    description: 'Sends a text message to a phone number',
    category: 'notify',
    icon: '💬',
    sfSymbol: 'message.fill',
    requiresIntegration: 'twilio',
    inputs: [
      {
        id: 'to',
        type: 'phone',
        label: 'Phone Number',
        placeholder: '+1 555 123 4567',
        required: true,
      },
      {
        id: 'message',
        type: 'string',
        label: 'Message',
        description: 'Text message content (max 160 chars for standard SMS)',
        required: true,
        validation: { max: 1600 },
        acceptsPreviousOutput: true,
      },
    ],
    outputs: [
      { id: 'sent', type: 'boolean', description: 'Whether SMS was sent', example: true },
      { id: 'messageId', type: 'string', description: 'SMS message ID' },
    ],
    codeTemplate: `
// Send SMS
const to = "{{input.to}}";
let message = "{{input.message}}";

// Use previous step output if message is empty
if (!message && previousSteps.length > 0) {
  const lastOutput = previousSteps[previousSteps.length - 1].data;
  message = typeof lastOutput === 'string' ? lastOutput : JSON.stringify(lastOutput);
}

const result = await integrations.sms.send({
  to,
  message,
});

return {
  sent: result.success,
  to,
  message,
  messageId: result.id,
  sentAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['sms', 'text', 'message', 'phone'],
  },

  // ============================================
  // AI PROCESSING
  // ============================================
  {
    id: 'ai_generate_text',
    name: 'AI Generate Text',
    description: 'Uses AI to generate text based on a prompt and context',
    category: 'ai',
    icon: '🤖',
    sfSymbol: 'sparkles',
    inputs: [
      {
        id: 'prompt',
        type: 'string',
        label: 'Prompt',
        description: 'Instructions for the AI (can include {{stepName.output}} for context)',
        placeholder: 'Write a birthday message for {{birthday.name}}',
        required: true,
        acceptsPreviousOutput: true,
      },
      {
        id: 'tone',
        type: 'select',
        label: 'Tone',
        required: false,
        default: 'professional',
        options: [
          { value: 'professional', label: 'Professional', emoji: '💼' },
          { value: 'casual', label: 'Casual', emoji: '😊' },
          { value: 'funny', label: 'Funny', emoji: '😄' },
          { value: 'formal', label: 'Formal', emoji: '📜' },
          { value: 'friendly', label: 'Friendly', emoji: '👋' },
          { value: 'roast', label: 'Roast Mode', emoji: '🔥' },
        ],
      },
      {
        id: 'maxLength',
        type: 'number',
        label: 'Max Length',
        description: 'Maximum character length for generated text',
        required: false,
        default: 500,
        validation: { min: 10, max: 4000 },
      },
      {
        id: 'examples',
        type: 'string',
        label: 'Style Examples',
        description: 'Optional examples to guide the AI style',
        placeholder: '"Hey mama!" or "Love you tons!"',
        required: false,
      },
    ],
    outputs: [
      { id: 'text', type: 'string', description: 'Generated text', example: 'Happy birthday! Wishing you an amazing day!' },
      { id: 'tokensUsed', type: 'number', description: 'AI tokens consumed', example: 45 },
    ],
    codeTemplate: `
// AI Generate Text
const prompt = "{{input.prompt}}";
const tone = "{{input.tone}}";
const maxLength = {{input.maxLength}};
const examples = "{{input.examples}}";

let fullPrompt = prompt;

if (tone) {
  fullPrompt += \`\\n\\nPlease write in a \${tone} tone.\`;
}

if (examples) {
  fullPrompt += \`\\n\\nHere are some style examples: \${examples}\`;
}

if (maxLength) {
  fullPrompt += \`\\n\\nKeep your response under \${maxLength} characters.\`;
}

const result = await ai.generate({
  prompt: fullPrompt,
  maxTokens: Math.ceil(maxLength / 4),
});

return {
  text: result.text,
  tokensUsed: result.usage?.totalTokens || 0,
  tone,
  generatedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: true,
    tags: ['ai', 'generate', 'text', 'llm', 'write', 'create'],
  },

  {
    id: 'ai_summarize',
    name: 'AI Summarize',
    description: 'Uses AI to summarize content from previous step',
    category: 'ai',
    icon: '📝',
    sfSymbol: 'doc.text',
    inputs: [
      {
        id: 'style',
        type: 'select',
        label: 'Summary Style',
        required: false,
        default: 'brief',
        options: [
          { value: 'brief', label: 'Brief (1-2 sentences)', emoji: '📌' },
          { value: 'bullets', label: 'Bullet Points', emoji: '•' },
          { value: 'detailed', label: 'Detailed Summary', emoji: '📄' },
          { value: 'headline', label: 'Headline Only', emoji: '📰' },
        ],
      },
      {
        id: 'maxItems',
        type: 'number',
        label: 'Max Items',
        description: 'For bullet style: max number of bullets',
        required: false,
        default: 5,
        showIf: { inputId: 'style', equals: 'bullets' },
      },
      {
        id: 'focus',
        type: 'string',
        label: 'Focus Area',
        description: 'What aspect to focus on (optional)',
        placeholder: 'key takeaways, action items, etc.',
        required: false,
      },
    ],
    outputs: [
      { id: 'summary', type: 'string', description: 'Generated summary' },
      { id: 'originalLength', type: 'number', description: 'Original content length' },
    ],
    codeTemplate: `
// AI Summarize
const style = "{{input.style}}";
const maxItems = {{input.maxItems}};
const focus = "{{input.focus}}";

// Get content from previous step
const previousData = previousSteps[previousSteps.length - 1]?.data;
const content = typeof previousData === 'string' 
  ? previousData 
  : JSON.stringify(previousData, null, 2);

let prompt = \`Summarize the following content:\n\n\${content}\n\n\`;

switch (style) {
  case 'brief':
    prompt += 'Provide a brief 1-2 sentence summary.';
    break;
  case 'bullets':
    prompt += \`Provide \${maxItems} bullet points summarizing the key points.\`;
    break;
  case 'detailed':
    prompt += 'Provide a detailed summary covering all important aspects.';
    break;
  case 'headline':
    prompt += 'Provide a single headline that captures the main point.';
    break;
}

if (focus) {
  prompt += \`\\n\\nFocus on: \${focus}\`;
}

const result = await ai.generate({ prompt });

return {
  summary: result.text,
  originalLength: content.length,
  style,
  summarizedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: true,
    tags: ['ai', 'summarize', 'summary', 'brief', 'digest'],
  },

  {
    id: 'ai_analyze',
    name: 'AI Analyze',
    description: 'Uses AI to analyze data and provide insights',
    category: 'ai',
    icon: '🔍',
    sfSymbol: 'magnifyingglass',
    inputs: [
      {
        id: 'analysisType',
        type: 'select',
        label: 'Analysis Type',
        required: true,
        options: [
          { value: 'sentiment', label: 'Sentiment Analysis', emoji: '😊' },
          { value: 'trends', label: 'Trend Detection', emoji: '📈' },
          { value: 'anomalies', label: 'Anomaly Detection', emoji: '⚠️' },
          { value: 'comparison', label: 'Comparison', emoji: '⚖️' },
          { value: 'custom', label: 'Custom Analysis', emoji: '🔧' },
        ],
      },
      {
        id: 'customPrompt',
        type: 'string',
        label: 'Custom Analysis Prompt',
        description: 'Describe what you want to analyze',
        required: false,
        showIf: { inputId: 'analysisType', equals: 'custom' },
      },
    ],
    outputs: [
      { id: 'analysis', type: 'object', description: 'Analysis results' },
      { id: 'confidence', type: 'number', description: 'Confidence score (0-1)', example: 0.85 },
      { id: 'summary', type: 'string', description: 'Plain language summary' },
    ],
    codeTemplate: `
// AI Analyze
const analysisType = "{{input.analysisType}}";
const customPrompt = "{{input.customPrompt}}";

const previousData = previousSteps[previousSteps.length - 1]?.data;
const content = typeof previousData === 'string' 
  ? previousData 
  : JSON.stringify(previousData, null, 2);

let prompt = '';

switch (analysisType) {
  case 'sentiment':
    prompt = \`Analyze the sentiment of this content and provide a score from -1 (very negative) to 1 (very positive):\n\n\${content}\n\nRespond in JSON format: { "sentiment": number, "summary": string, "keywords": string[] }\`;
    break;
  case 'trends':
    prompt = \`Identify any trends or patterns in this data:\n\n\${content}\n\nRespond in JSON format: { "trends": string[], "summary": string }\`;
    break;
  case 'anomalies':
    prompt = \`Identify any anomalies or unusual patterns in this data:\n\n\${content}\n\nRespond in JSON format: { "anomalies": string[], "severity": "low"|"medium"|"high", "summary": string }\`;
    break;
  case 'comparison':
    prompt = \`Compare and contrast the elements in this data:\n\n\${content}\n\nRespond in JSON format: { "similarities": string[], "differences": string[], "summary": string }\`;
    break;
  case 'custom':
    prompt = \`\${customPrompt}\n\nData to analyze:\n\n\${content}\n\nRespond in JSON format with your analysis.\`;
    break;
}

const result = await ai.generate({ prompt });

let analysis;
try {
  analysis = JSON.parse(result.text);
} catch {
  analysis = { raw: result.text };
}

return {
  analysis,
  confidence: 0.85,
  summary: analysis.summary || result.text.slice(0, 200),
  analysisType,
  analyzedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['ai', 'analyze', 'insight', 'sentiment', 'trends'],
  },

  // ============================================
  // INTEGRATIONS
  // ============================================
  {
    id: 'google_calendar_events',
    name: 'Get Calendar Events',
    description: 'Fetches upcoming events from Google Calendar',
    category: 'integrate',
    icon: '📅',
    sfSymbol: 'calendar',
    requiresIntegration: 'google',
    inputs: [
      {
        id: 'timeRange',
        type: 'select',
        label: 'Time Range',
        required: false,
        default: 'today',
        options: [
          { value: 'today', label: 'Today' },
          { value: 'tomorrow', label: 'Tomorrow' },
          { value: 'week', label: 'This Week' },
          { value: 'month', label: 'This Month' },
        ],
      },
      {
        id: 'maxResults',
        type: 'number',
        label: 'Max Events',
        required: false,
        default: 10,
        validation: { min: 1, max: 50 },
      },
    ],
    outputs: [
      { id: 'events', type: 'array', description: 'List of calendar events' },
      { id: 'count', type: 'number', description: 'Number of events found', example: 5 },
    ],
    codeTemplate: `
// Get Google Calendar events
const timeRange = "{{input.timeRange}}";
const maxResults = {{input.maxResults}};

const now = new Date();
let timeMin = new Date(now);
let timeMax = new Date(now);

switch (timeRange) {
  case 'today':
    timeMax.setHours(23, 59, 59, 999);
    break;
  case 'tomorrow':
    timeMin.setDate(timeMin.getDate() + 1);
    timeMin.setHours(0, 0, 0, 0);
    timeMax.setDate(timeMax.getDate() + 1);
    timeMax.setHours(23, 59, 59, 999);
    break;
  case 'week':
    timeMax.setDate(timeMax.getDate() + 7);
    break;
  case 'month':
    timeMax.setMonth(timeMax.getMonth() + 1);
    break;
}

const events = await integrations.google.calendar.listEvents({
  timeMin: timeMin.toISOString(),
  timeMax: timeMax.toISOString(),
  maxResults,
  singleEvents: true,
  orderBy: 'startTime',
});

return {
  events: events.map(e => ({
    id: e.id,
    title: e.summary,
    start: e.start.dateTime || e.start.date,
    end: e.end.dateTime || e.end.date,
    location: e.location,
    description: e.description,
  })),
  count: events.length,
  timeRange,
  fetchedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: true,
    tags: ['calendar', 'google', 'events', 'schedule', 'meetings'],
  },

  {
    id: 'slack_send_message',
    name: 'Send Slack Message',
    description: 'Sends a message to a Slack channel',
    category: 'integrate',
    icon: '💬',
    sfSymbol: 'bubble.left.fill',
    requiresIntegration: 'slack',
    inputs: [
      {
        id: 'channel',
        type: 'string',
        label: 'Channel',
        description: 'Slack channel name or ID',
        placeholder: '#general',
        required: true,
      },
      {
        id: 'message',
        type: 'string',
        label: 'Message',
        required: true,
        acceptsPreviousOutput: true,
      },
      {
        id: 'unfurlLinks',
        type: 'boolean',
        label: 'Unfurl Links',
        description: 'Show link previews',
        required: false,
        default: true,
      },
    ],
    outputs: [
      { id: 'sent', type: 'boolean', description: 'Whether message was sent', example: true },
      { id: 'timestamp', type: 'string', description: 'Slack message timestamp' },
    ],
    codeTemplate: `
// Send Slack message
const channel = "{{input.channel}}";
let message = "{{input.message}}";
const unfurlLinks = {{input.unfurlLinks}};

// Use previous step output if message is empty
if (!message && previousSteps.length > 0) {
  const lastOutput = previousSteps[previousSteps.length - 1].data;
  message = typeof lastOutput === 'string' ? lastOutput : JSON.stringify(lastOutput, null, 2);
}

const result = await integrations.slack.chat.postMessage({
  channel,
  text: message,
  unfurl_links: unfurlLinks,
});

return {
  sent: result.ok,
  timestamp: result.ts,
  channel,
  sentAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['slack', 'message', 'chat', 'team', 'communication'],
  },

  // ============================================
  // DATA TRANSFORMATION
  // ============================================
  {
    id: 'format_output',
    name: 'Format Output',
    description: 'Formats data into a human-readable format',
    category: 'transform',
    icon: '✨',
    sfSymbol: 'text.badge.star',
    inputs: [
      {
        id: 'format',
        type: 'select',
        label: 'Output Format',
        required: true,
        options: [
          { value: 'text', label: 'Plain Text', emoji: '📄' },
          { value: 'html', label: 'HTML', emoji: '🌐' },
          { value: 'markdown', label: 'Markdown', emoji: '📝' },
          { value: 'json', label: 'JSON', emoji: '{ }' },
          { value: 'table', label: 'Table', emoji: '📊' },
        ],
      },
      {
        id: 'template',
        type: 'string',
        label: 'Template',
        description: 'Template string with {{field}} placeholders',
        placeholder: 'Price: ${{price}}, Change: {{changePercent}}%',
        required: false,
      },
    ],
    outputs: [
      { id: 'formatted', type: 'string', description: 'Formatted output' },
      { id: 'format', type: 'string', description: 'Output format used' },
    ],
    codeTemplate: `
// Format output
const format = "{{input.format}}";
const template = "{{input.template}}";

const prevStepData = previousSteps[previousSteps.length - 1]?.data;

if (!prevStepData) {
  throw new Error('No data from previous step to format');
}

let formatted = '';

if (template) {
  // Use template
  formatted = template.replace(/\\{\\{(\\w+)\\}\\}/g, (_, key) => {
    return prevStepData[key] !== undefined ? String(prevStepData[key]) : \`{{\${key}}}\`;
  });
} else {
  // Default formatting based on format type
  switch (format) {
    case 'text':
      formatted = Object.entries(prevStepData)
        .map(([k, v]) => \`\${k}: \${v}\`)
        .join('\\n');
      break;
    case 'html':
      formatted = '<ul>' + Object.entries(prevStepData)
        .map(([k, v]) => \`<li><strong>\${k}:</strong> \${v}</li>\`)
        .join('') + '</ul>';
      break;
    case 'markdown':
      formatted = Object.entries(prevStepData)
        .map(([k, v]) => \`- **\${k}**: \${v}\`)
        .join('\\n');
      break;
    case 'json':
      formatted = JSON.stringify(prevStepData, null, 2);
      break;
    case 'table':
      const keys = Object.keys(prevStepData);
      formatted = '| ' + keys.join(' | ') + ' |\\n';
      formatted += '| ' + keys.map(() => '---').join(' | ') + ' |\\n';
      formatted += '| ' + keys.map(k => String(prevStepData[k])).join(' | ') + ' |';
      break;
  }
}

return {
  formatted,
  format,
  originalData: data,
};
`.trim(),
    hasDefaults: true,
    tags: ['format', 'output', 'template', 'text', 'html', 'markdown'],
  },

  {
    id: 'aggregate_data',
    name: 'Aggregate Data',
    description: 'Aggregates array data with sum, average, count, etc.',
    category: 'transform',
    icon: '📊',
    sfSymbol: 'chart.bar.fill',
    inputs: [
      {
        id: 'operation',
        type: 'select',
        label: 'Operation',
        required: true,
        options: [
          { value: 'sum', label: 'Sum', emoji: '➕' },
          { value: 'average', label: 'Average', emoji: '📈' },
          { value: 'count', label: 'Count', emoji: '#️⃣' },
          { value: 'min', label: 'Minimum', emoji: '⬇️' },
          { value: 'max', label: 'Maximum', emoji: '⬆️' },
          { value: 'groupBy', label: 'Group By', emoji: '📁' },
        ],
      },
      {
        id: 'field',
        type: 'string',
        label: 'Field to Aggregate',
        description: 'Field name in array items',
        placeholder: 'amount',
        required: false,
      },
      {
        id: 'groupByField',
        type: 'string',
        label: 'Group By Field',
        required: false,
        showIf: { inputId: 'operation', equals: 'groupBy' },
      },
    ],
    outputs: [
      { id: 'result', type: 'number', description: 'Aggregation result' },
      { id: 'items', type: 'number', description: 'Number of items processed' },
    ],
    codeTemplate: `
// Aggregate data
const operation = "{{input.operation}}";
const field = "{{input.field}}";
const groupByField = "{{input.groupByField}}";

const prevStepData = previousSteps[previousSteps.length - 1]?.data;
const items = Array.isArray(prevStepData) ? prevStepData : (prevStepData?.items || prevStepData?.results || [prevStepData]);

if (!items.length) {
  return { result: 0, items: 0, error: 'No data to aggregate' };
}

let result;

switch (operation) {
  case 'sum':
    result = items.reduce((sum, item) => sum + (Number(field ? item[field] : item) || 0), 0);
    break;
  case 'average':
    const total = items.reduce((sum, item) => sum + (Number(field ? item[field] : item) || 0), 0);
    result = total / items.length;
    break;
  case 'count':
    result = items.length;
    break;
  case 'min':
    result = Math.min(...items.map(item => Number(field ? item[field] : item) || Infinity));
    break;
  case 'max':
    result = Math.max(...items.map(item => Number(field ? item[field] : item) || -Infinity));
    break;
  case 'groupBy':
    result = items.reduce((groups, item) => {
      const key = item[groupByField] || 'unknown';
      groups[key] = groups[key] || [];
      groups[key].push(item);
      return groups;
    }, {});
    break;
}

return {
  result,
  items: items.length,
  operation,
  field,
};
`.trim(),
    hasDefaults: false,
    tags: ['aggregate', 'sum', 'average', 'count', 'data', 'statistics'],
  },

  // ============================================
  // SPECIAL PURPOSE
  // ============================================
  {
    id: 'wait',
    name: 'Wait',
    description: 'Pauses execution for a specified duration',
    category: 'logic',
    icon: '⏱️',
    sfSymbol: 'timer',
    inputs: [
      {
        id: 'duration',
        type: 'number',
        label: 'Duration (seconds)',
        required: true,
        default: 5,
        validation: { min: 1, max: 300 },
      },
    ],
    outputs: [
      { id: 'waited', type: 'number', description: 'Seconds waited', example: 5 },
    ],
    codeTemplate: `
// Wait
const duration = {{input.duration}};

await new Promise(resolve => setTimeout(resolve, duration * 1000));

return {
  waited: duration,
  resumedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: true,
    tags: ['wait', 'delay', 'pause', 'timer', 'sleep'],
  },

  {
    id: 'store_data',
    name: 'Store Data',
    description: 'Stores data for use in future runs',
    category: 'data',
    icon: '💾',
    sfSymbol: 'externaldrive.fill',
    inputs: [
      {
        id: 'key',
        type: 'string',
        label: 'Storage Key',
        description: 'Unique identifier for this data',
        placeholder: 'last_stock_price',
        required: true,
      },
      {
        id: 'value',
        type: 'string',
        label: 'Value',
        description: 'Value to store (use {{step.field}} for previous step data)',
        required: false,
        acceptsPreviousOutput: true,
      },
    ],
    outputs: [
      { id: 'stored', type: 'boolean', description: 'Whether data was stored', example: true },
      { id: 'key', type: 'string', description: 'Storage key used' },
    ],
    codeTemplate: `
// Store data
const key = "{{input.key}}";
let value = {{input.value}};

// Use previous step output if no value specified
if (value === undefined && previousSteps.length > 0) {
  value = previousSteps[previousSteps.length - 1].data;
}

await storage.set(context.prophecyId, key, value);

return {
  stored: true,
  key,
  value,
  storedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['store', 'save', 'persist', 'data', 'memory'],
  },

  {
    id: 'retrieve_data',
    name: 'Retrieve Data',
    description: 'Retrieves previously stored data',
    category: 'data',
    icon: '📂',
    sfSymbol: 'folder.fill',
    inputs: [
      {
        id: 'key',
        type: 'string',
        label: 'Storage Key',
        description: 'Key used when storing the data',
        placeholder: 'last_stock_price',
        required: true,
      },
      {
        id: 'defaultValue',
        type: 'string',
        label: 'Default Value',
        description: 'Value to use if key not found',
        required: false,
      },
    ],
    outputs: [
      { id: 'data', type: 'object', description: 'Retrieved data' },
      { id: 'found', type: 'boolean', description: 'Whether data was found', example: true },
    ],
    codeTemplate: `
// Retrieve data
const key = "{{input.key}}";
const defaultValue = {{input.defaultValue}};

const storedData = await storage.get(prpht.prophecyId, key);
const found = storedData !== undefined;

return {
  data: found ? storedData : defaultValue,
  found,
  key,
  retrievedAt: new Date().toISOString(),
};
`.trim(),
    hasDefaults: false,
    tags: ['retrieve', 'load', 'get', 'data', 'memory'],
  },

  // ============================================
  // COMPUTER USE (AI browser automation)
  // ============================================
  {
    id: 'computer_use_fill_form',
    name: 'Fill Form',
    description: 'AI-powered browser automation: navigate to a URL, fill form fields, and submit. Uses vision + Playwright.',
    category: 'integrate',
    icon: '📝',
    sfSymbol: 'doc.badge.plus',
    language: 'computer-use',
    inputs: [
      {
        id: 'url',
        type: 'url',
        label: 'Page URL',
        description: 'The page containing the form',
        placeholder: 'https://example.com/contact',
        required: true,
      },
      {
        id: 'instruction',
        type: 'string',
        label: 'Instructions',
        description: 'What to fill and submit (e.g. "Fill email with {{email}}, message with {{message}}, click Submit")',
        placeholder: 'Fill the contact form and submit. Use {{field}} for previous step data.',
        required: true,
        acceptsPreviousOutput: true,
      },
    ],
    outputs: [
      { id: 'success', type: 'boolean', description: 'Whether the form was submitted', example: true },
      { id: 'output', type: 'object', description: 'Optional data returned by the step' },
    ],
    codeTemplate: `Navigate to {{input.url}}. {{input.instruction}}. Submit the form and confirm when done.`,
    hasDefaults: false,
    tags: ['computer-use', 'form', 'browser', 'automation', 'vision'],
  },
  {
    id: 'computer_use_scrape_extract',
    name: 'Scrape and Extract',
    description: 'AI-powered browser automation: open a URL, scrape visible content (tables, lists, text), and return structured data.',
    category: 'data',
    icon: '🔍',
    sfSymbol: 'magnifyingglass',
    language: 'computer-use',
    inputs: [
      {
        id: 'url',
        type: 'url',
        label: 'Page URL',
        description: 'The page to scrape',
        placeholder: 'https://example.com/data',
        required: true,
      },
      {
        id: 'instruction',
        type: 'string',
        label: 'What to extract',
        description: 'Describe what data to extract (e.g. "Extract the pricing table as an array of objects")',
        placeholder: 'Extract the table as JSON array. Include columns: name, price, date.',
        required: true,
      },
    ],
    outputs: [
      { id: 'data', type: 'array', description: 'Extracted data (e.g. table rows)' },
      { id: 'success', type: 'boolean', description: 'Whether extraction succeeded', example: true },
    ],
    codeTemplate: `Navigate to {{input.url}}. {{input.instruction}}. Extract the requested data as JSON and return it when done.`,
    hasDefaults: false,
    tags: ['computer-use', 'scrape', 'extract', 'browser', 'vision'],
  },

  // ============================================
  // CUSTOM / FREEFORM (Desktop power users)
  // ============================================
  {
    id: 'custom_code',
    name: 'Custom Code',
    description: 'Write completely custom JavaScript code - for advanced users who need full flexibility',
    category: 'transform',
    icon: '💻',
    sfSymbol: 'chevron.left.forwardslash.chevron.right',
    inputs: [
      {
        id: 'code',
        type: 'string',
        label: 'JavaScript Code',
        description: 'Write any JavaScript code. Use fetch() for APIs, getStepData() for previous steps, etc.',
        required: true,
      },
      {
        id: 'description',
        type: 'string',
        label: 'Description',
        description: 'What does this code do?',
        placeholder: 'Fetches data from my custom API and transforms it',
        required: false,
      },
    ],
    outputs: [
      { id: 'result', type: 'object', description: 'Whatever the code returns' },
    ],
    codeTemplate: `{{input.code}}`,
    hasDefaults: false,
    tags: ['custom', 'code', 'advanced', 'freeform', 'javascript'],
  },

  {
    id: 'custom_api_call',
    name: 'Custom API Call',
    description: 'Call any REST API with full control over headers, body, and authentication',
    category: 'data',
    icon: '🔌',
    sfSymbol: 'bolt.fill',
    inputs: [
      {
        id: 'url',
        type: 'url',
        label: 'API URL',
        placeholder: 'https://api.example.com/v1/endpoint',
        required: true,
      },
      {
        id: 'method',
        type: 'select',
        label: 'Method',
        required: true,
        default: 'GET',
        options: [
          { value: 'GET', label: 'GET' },
          { value: 'POST', label: 'POST' },
          { value: 'PUT', label: 'PUT' },
          { value: 'PATCH', label: 'PATCH' },
          { value: 'DELETE', label: 'DELETE' },
        ],
      },
      {
        id: 'headers',
        type: 'json',
        label: 'Headers (JSON)',
        description: 'Custom headers as JSON object',
        placeholder: '{"Authorization": "Bearer xxx", "X-Custom-Header": "value"}',
        required: false,
      },
      {
        id: 'body',
        type: 'json',
        label: 'Request Body (JSON)',
        description: 'Request body for POST/PUT/PATCH',
        required: false,
        showIf: { inputId: 'method', notEquals: 'GET' },
      },
      {
        id: 'authIntegration',
        type: 'string',
        label: 'Integration for Auth',
        description: 'If you need auth from an integration, enter its name (e.g., "stripe")',
        placeholder: 'stripe',
        required: false,
      },
      {
        id: 'responseType',
        type: 'select',
        label: 'Response Type',
        required: false,
        default: 'json',
        options: [
          { value: 'json', label: 'JSON' },
          { value: 'text', label: 'Plain Text' },
          { value: 'blob', label: 'Binary/Blob' },
        ],
      },
    ],
    outputs: [
      { id: 'data', type: 'object', description: 'Response data' },
      { id: 'status', type: 'number', description: 'HTTP status code' },
      { id: 'headers', type: 'object', description: 'Response headers' },
    ],
    codeTemplate: `
// Custom API Call
const url = "{{input.url}}";
const method = "{{input.method}}";
const customHeaders = {{input.headers}} || {};
const body = {{input.body}};
const authIntegration = "{{input.authIntegration}}";
const responseType = "{{input.responseType}}";

// Build headers
const headers = {
  'Content-Type': 'application/json',
  ...customHeaders,
};

// Add auth if integration specified
if (authIntegration) {
  const token = await getToken(authIntegration);
  if (token) {
    headers['Authorization'] = \`Bearer \${token}\`;
  }
}

// Make the request
const options = { method, headers };
if (body && method !== 'GET') {
  options.body = JSON.stringify(body);
}

const response = await fetch(url, options);

// Parse response
let data;
switch (responseType) {
  case 'text':
    data = await response.text();
    break;
  case 'blob':
    data = await response.blob();
    break;
  default:
    data = await response.json();
}

// Get response headers
const responseHeaders = {};
response.headers.forEach((value, key) => {
  responseHeaders[key] = value;
});

return {
  data,
  status: response.status,
  headers: responseHeaders,
  ok: response.ok,
};
`.trim(),
    hasDefaults: false,
    tags: ['api', 'http', 'rest', 'custom', 'advanced', 'fetch'],
  },

  {
    id: 'run_javascript',
    name: 'Run JavaScript',
    description: 'Execute JavaScript with access to previous step data - great for data transformation',
    category: 'transform',
    icon: '⚡',
    sfSymbol: 'bolt.circle.fill',
    inputs: [
      {
        id: 'code',
        type: 'string',
        label: 'JavaScript Code',
        description: 'Code to execute. "input" contains previous step data. Return the result.',
        placeholder: 'return input.items.filter(i => i.active).map(i => i.name);',
        required: true,
      },
    ],
    outputs: [
      { id: 'result', type: 'object', description: 'The returned value' },
    ],
    codeTemplate: `
// Run JavaScript
const stepInput = previousSteps[previousSteps.length - 1]?.data;

// User code (wrapped in async IIFE)
// Note: 'input' is available inside the IIFE as alias for stepInput
const result = await (async () => {
  const input = stepInput; // Alias for user convenience
  {{input.code}}
})();

return { result };
`.trim(),
    hasDefaults: false,
    tags: ['javascript', 'transform', 'code', 'custom', 'script'],
  },
];

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Get a step type by ID
 */
export function getStepType(id: string): StepTypeSchema | undefined {
  return STEP_REGISTRY.find(step => step.id === id);
}

/**
 * Get all step types in a category
 */
export function getStepsByCategory(category: StepCategory): StepTypeSchema[] {
  return STEP_REGISTRY.filter(step => step.category === category);
}

/**
 * Search step types by query
 */
export function searchStepTypes(query: string): StepTypeSchema[] {
  const lowercaseQuery = query.toLowerCase();
  return STEP_REGISTRY.filter(step => 
    step.name.toLowerCase().includes(lowercaseQuery) ||
    step.description.toLowerCase().includes(lowercaseQuery) ||
    step.tags?.some(tag => tag.toLowerCase().includes(lowercaseQuery))
  );
}

/**
 * Get all step types that don't require user input (have defaults)
 */
export function getAutoConfigurableSteps(): StepTypeSchema[] {
  return STEP_REGISTRY.filter(step => step.hasDefaults);
}

/**
 * Get required inputs for a step type (inputs without defaults that are required)
 */
export function getRequiredInputs(stepTypeId: string): InputSchema[] {
  const stepType = getStepType(stepTypeId);
  if (!stepType) return [];
  return stepType.inputs.filter(input => input.required && input.default === undefined);
}

/**
 * Validate input values against a step type schema
 */
export function validateInputs(
  stepTypeId: string, 
  values: Record<string, unknown>
): { valid: boolean; errors: string[] } {
  const stepType = getStepType(stepTypeId);
  if (!stepType) {
    return { valid: false, errors: [`Unknown step type: ${stepTypeId}`] };
  }

  const errors: string[] = [];

  for (const input of stepType.inputs) {
    const value = values[input.id];

    // Check required
    if (input.required && input.default === undefined && (value === undefined || value === '')) {
      errors.push(`${input.label} is required`);
      continue;
    }

    // Skip validation if no value and not required
    if (value === undefined || value === '') continue;

    // Type-specific validation
    if (input.validation) {
      const { pattern, min, max } = input.validation;

      if (pattern && typeof value === 'string' && !new RegExp(pattern).test(value)) {
        errors.push(`${input.label} has invalid format`);
      }

      if (input.type === 'number') {
        const numValue = Number(value);
        if (min !== undefined && numValue < min) {
          errors.push(`${input.label} must be at least ${min}`);
        }
        if (max !== undefined && numValue > max) {
          errors.push(`${input.label} must be at most ${max}`);
        }
      }

      if (input.type === 'string' && typeof value === 'string') {
        if (min !== undefined && value.length < min) {
          errors.push(`${input.label} must be at least ${min} characters`);
        }
        if (max !== undefined && value.length > max) {
          errors.push(`${input.label} must be at most ${max} characters`);
        }
      }
    }

    // Email validation
    if (input.type === 'email' && typeof value === 'string') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value)) {
        errors.push(`${input.label} must be a valid email address`);
      }
    }

    // Phone validation (basic)
    if (input.type === 'phone' && typeof value === 'string') {
      const phoneRegex = /^\+?[\d\s-()]{10,}$/;
      if (!phoneRegex.test(value)) {
        errors.push(`${input.label} must be a valid phone number`);
      }
    }

    // URL validation
    if (input.type === 'url' && typeof value === 'string') {
      try {
        new URL(value);
      } catch {
        errors.push(`${input.label} must be a valid URL`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Get a summary of the step registry for AI context
 */
export function getStepRegistrySummary(): string {
  const categories = [...new Set(STEP_REGISTRY.map(s => s.category))];
  
  let summary = 'Available Step Types:\n\n';
  
  for (const category of categories) {
    const steps = getStepsByCategory(category);
    summary += `## ${category.toUpperCase()}\n`;
    for (const step of steps) {
      const requiredInputs = step.inputs.filter(i => i.required && i.default === undefined);
      summary += `- **${step.id}**: ${step.description}`;
      if (requiredInputs.length > 0) {
        summary += ` (requires: ${requiredInputs.map(i => i.id).join(', ')})`;
      }
      summary += '\n';
    }
    summary += '\n';
  }
  
  return summary;
}

export default STEP_REGISTRY;

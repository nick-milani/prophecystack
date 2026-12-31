import { ProphecyStep } from '../store/useBuilderStore';

// Mock builder data for a prophecy
export const mockBuilderData = {
  prophecyId: '1',
  prophecyTitle: 'Daily Stripe Revenue Prophet',
  workspaceId: 'growth',
  workspaceName: 'Growth Ops',
  currentVersion: '1.2.0',
  lastTestedVersion: '1.2.0',
  hasChangesSinceLastTest: false,
  deployedVersions: {
    dev: '1.2.0',
    test: '1.1.5',
    prod: '1.1.5',
  },
  steps: [
    {
      id: 'step-1',
      title: 'Fetch Stripe Charges',
      description: 'Retrieve all charges from Stripe API',
      language: 'javascript' as const,
      code: `async function fetchStripeCharges() {
  // Credentials are injected by the platform
  const apiKey = credentials.stripe.secretKey;
  
  const yesterday = Math.floor(Date.now() / 1000) - 86400;
  const url = \`https://api.stripe.com/v1/charges?limit=100&created[gte]=\${yesterday}\`;
  
  const response = await fetch(url, {
    headers: {
      'Authorization': \`Bearer \${apiKey}\`,
    }
  });
  
  const stripeResponse = await response.json();
  return stripeResponse.data; // Stripe returns charges in data.data
}`,
      isEnabled: true,
      validationStatus: 'validated' as const,
      stepLabel: '1',
      lastTestedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
    {
      id: 'step-2',
      title: 'Calculate Daily Revenue',
      description: 'Sum up all charges for the day',
      language: 'javascript' as const,
      code: `function calculateDailyRevenue(charges) {
  return charges.reduce((sum, charge) => {
    return sum + (charge.amount / 100);
  }, 0);
}`,
      isEnabled: true,
      validationStatus: 'validated' as const,
      stepLabel: '2',
      lastTestedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
    {
      id: 'step-3',
      title: 'Generate AI Summary',
      description: 'Create a summary using Gemini',
      language: 'javascript' as const,
      code: `async function generateSummary(revenue) {
  const { GoogleGenerativeAI } = require('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
  
  const prompt = \`Summarize today's revenue: $\${revenue}\`;
  const result = await model.generateContent(prompt);
  return result.response.text();
}`,
      isEnabled: true,
      validationStatus: 'validated' as const,
      stepLabel: '3',
      lastTestedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
    {
      id: 'step-4a',
      title: 'Write to Notion',
      description: 'Save summary to Notion database',
      language: 'javascript' as const,
      code: `async function writeToNotion(summary) {
  const { Client } = require('@notionhq/client');
  const notion = new Client({ auth: process.env.NOTION_API_KEY });
  
  await notion.pages.create({
    parent: { database_id: process.env.NOTION_DB_ID },
    properties: {
      Title: { title: [{ text: { content: 'Daily Revenue Summary' } }] },
      Summary: { rich_text: [{ text: { content: summary } }] },
      Date: { date: { start: new Date().toISOString() } }
    }
  });
}`,
      isEnabled: true,
      validationStatus: 'validated' as const,
      parallelGroupId: 'group-4',
      stepLabel: '4a',
      lastTestedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
    {
      id: 'step-4b',
      title: 'Post to Slack',
      description: 'Send notification to Slack channel',
      language: 'javascript' as const,
      code: `const token = await getToken('slack');
const summaryData = getStepData('Generate Summary');

// Get the message text
let message = summaryData?.report || summaryData?.message || JSON.stringify(summaryData);

// IMPORTANT: Replace escaped \\n with real newlines
message = message.replace(/\\\\n/g, '\\n');

const response = await fetch('https://slack.com/api/chat.postMessage', {
  method: 'POST',
  headers: {
    'Authorization': \`Bearer \${token}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ channel: '#general', text: message }),
});

const result = await response.json();
if (!result.ok) throw new Error(\`Slack API error: \${result.error}\`);
return { posted: true, channel: result.channel };`,
      isEnabled: true,
      validationStatus: 'validated' as const,
      parallelGroupId: 'group-4',
      stepLabel: '4b',
      lastTestedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
  ] as ProphecyStep[],
  editHistory: [
    {
      id: 'edit-1',
      timestamp: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      description: 'Created prophecy',
      version: '1.0.0',
    },
    {
      id: 'edit-2',
      timestamp: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      description: 'Added parallel execution for Notion and Slack',
      version: '1.1.0',
    },
    {
      id: 'edit-3',
      timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      description: 'Updated revenue calculation logic',
      version: '1.1.5',
    },
    {
      id: 'edit-4',
      timestamp: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
      description: 'Improved error handling in Stripe fetch',
      version: '1.2.0',
    },
  ],
};


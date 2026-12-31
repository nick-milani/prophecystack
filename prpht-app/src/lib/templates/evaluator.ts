/**
 * Template Evaluator
 * 
 * Critically evaluates AI-generated templates before accepting them.
 * Tests:
 * - Prompt completeness and UX
 * - Workflow feasibility
 * - Integration availability
 * - Output quality via mock execution
 * - Viral potential
 * 
 * Templates must score >= 70/100 to be accepted.
 */

import Anthropic from '@anthropic-ai/sdk';
import { prisma } from '@/lib/db/prisma';
import { type PreBuiltTemplate } from './index';
import { createProvider } from '@/lib/ai/integration-providers';

// Minimum score to accept a template
export const MIN_ACCEPTABLE_SCORE = 70;
const MAX_IMPROVEMENT_ATTEMPTS = 3;

// Known feasible integrations (verified we can actually connect)
const FEASIBLE_INTEGRATIONS = new Set([
  // Auth-based integrations
  'google', 'gmail', 'google-calendar', 'google-sheets', 'google-drive',
  'slack', 'discord', 'notion', 'linear', 'github', 'gitlab',
  'spotify', 'twitter', 'x', 'reddit', 'instagram',
  'stripe', 'plaid', 'coinbase',
  'twilio', 'sendgrid', 'mailgun',
  'openai', 'anthropic',
  'airtable', 'zapier', 'make',
  
  // API-based (no auth needed)
  'weather', 'news', 'stocks', 'crypto',
  'rss', 'webhooks', 'http',
  
  // Device/local
  'location', 'contacts', 'calendar', 'photos',
  'manual', 'csv', 'file',
]);

// Integrations that are NOT feasible or require enterprise agreements
const INFEASIBLE_INTEGRATIONS = new Set([
  'venmo', // No public API
  'cashapp', // No public API
  'uber', // Consumer API deprecated
  'lyft', // No consumer API
  'doordash', // No consumer API
  'tiktok', // Limited API access
  'snapchat', // No public read API
  'whatsapp', // Business API only, complex
  'facebook', // Heavily restricted
  'linkedin', // Very restricted API
  'apple-music', // Complex auth
  'youtube-music', // No separate API
  'hinge', 'bumble', 'tinder', // No APIs
  'bank-of-america', 'chase', 'wells-fargo', // No direct APIs (use Plaid)
]);

export interface EvaluationResult {
  score: number;
  passed: boolean;
  breakdown: {
    promptQuality: number;      // 0-20: Are prompts clear, well-typed, complete?
    workflowFeasibility: number; // 0-25: Can this actually be built?
    integrationCheck: number;    // 0-20: Are integrations available?
    outputQuality: number;       // 0-20: Does mock output look good?
    viralPotential: number;      // 0-15: Would people share this?
  };
  issues: string[];
  suggestions: string[];
  mockOutput?: {
    headline: string;
    preview: string;
    items?: { label: string; sublabel?: string }[];
  };
}

interface MockIntegrationData {
  [key: string]: unknown;
}

/**
 * Main evaluation function
 */
export async function evaluateTemplate(
  template: PreBuiltTemplate
): Promise<EvaluationResult> {
  const issues: string[] = [];
  const suggestions: string[] = [];
  
  // 1. Evaluate prompt quality (0-20)
  const promptScore = evaluatePrompts(template, issues, suggestions);
  
  // 2. Evaluate workflow feasibility (0-25)
  const workflowScore = evaluateWorkflow(template, issues, suggestions);
  
  // 3. Check integration availability (0-20)
  const integrationScore = await evaluateIntegrations(template, issues, suggestions);
  
  // 4. Generate mock output and evaluate quality (0-20)
  const { outputScore, mockOutput } = await evaluateOutput(template, issues, suggestions);
  
  // 5. Evaluate viral potential (0-15)
  const viralScore = evaluateViralPotential(template, issues, suggestions);
  
  const totalScore = promptScore + workflowScore + integrationScore + outputScore + viralScore;
  
  return {
    score: totalScore,
    passed: totalScore >= MIN_ACCEPTABLE_SCORE,
    breakdown: {
      promptQuality: promptScore,
      workflowFeasibility: workflowScore,
      integrationCheck: integrationScore,
      outputQuality: outputScore,
      viralPotential: viralScore,
    },
    issues,
    suggestions,
    mockOutput,
  };
}

/**
 * Evaluate prompt quality (0-20 points)
 */
function evaluatePrompts(
  template: PreBuiltTemplate,
  issues: string[],
  suggestions: string[]
): number {
  let score = 20;
  const prompts = template.prompts || [];
  
  // Must have at least one prompt
  if (prompts.length === 0) {
    issues.push('Template has no prompts - users need to configure something');
    score -= 10;
  }
  
  // Check for required prompts
  const hasDeliveryChannel = prompts.some(p => 
    p.type === 'delivery_channels' || (p.id && (p.id.includes('delivery') || p.id.includes('notify')))
  );
  if (!hasDeliveryChannel) {
    suggestions.push('Consider adding a delivery channel prompt so users can choose how to receive output');
    score -= 3;
  }
  
  // Check prompt types are valid
  const validTypes = new Set([
    'text', 'email', 'phone', 'select', 'time', 'schedule',
    'delivery_channels', 'city', 'number', 'currency', 'date', 'datetime',
    'data_source', 'ai_tone', 'address'
  ]);
  
  for (const prompt of prompts) {
    const promptId = prompt.id || 'unnamed';
    
    if (!validTypes.has(prompt.type)) {
      issues.push(`Invalid prompt type '${prompt.type}' for prompt '${promptId}'`);
      score -= 3;
    }
    
    // Check for placeholder
    if (!prompt.placeholder && prompt.type === 'text') {
      suggestions.push(`Prompt '${promptId}' should have a placeholder example`);
      score -= 1;
    }
    
    // Check for clear label
    if (!prompt.label || prompt.label.length < 5) {
      issues.push(`Prompt '${promptId}' has unclear label`);
      score -= 2;
    }
    
    // Check select has options
    if (prompt.type === 'select' && (!prompt.options || prompt.options.length === 0)) {
      issues.push(`Select prompt '${promptId}' has no options`);
      score -= 5;
    }
  }
  
  // Check for duplicate IDs
  const ids = prompts.map(p => p.id);
  const uniqueIds = new Set(ids);
  if (ids.length !== uniqueIds.size) {
    issues.push('Template has duplicate prompt IDs');
    score -= 5;
  }
  
  return Math.max(0, score);
}

/**
 * Evaluate workflow feasibility (0-25 points)
 */
function evaluateWorkflow(
  template: PreBuiltTemplate,
  issues: string[],
  suggestions: string[]
): number {
  let score = 25;
  const workflow = template.workflow;
  
  if (!workflow) {
    issues.push('Template has no workflow defined');
    return 0;
  }
  
  // Check trigger type
  if (!workflow.triggerType) {
    issues.push('Workflow has no trigger type');
    score -= 5;
  }
  
  // Check steps exist
  const steps = workflow.steps || [];
  if (steps.length === 0) {
    issues.push('Workflow has no steps');
    return 0;
  }
  
  // Validate step types
  const validStepTypes = new Set([
    'fetch', 'ai_analysis', 'notify', 'send_sms', 'send_email',
    'get_weather', 'get_stock_price', 'check_condition', 'aggregate_data',
    'compare_sources', 'monitor_social', 'schedule'
  ]);
  
  for (const step of steps) {
    if (!validStepTypes.has(step.type)) {
      issues.push(`Unknown step type '${step.type}'`);
      score -= 5;
    }
    
    // Check step has config
    if (!step.config) {
      suggestions.push(`Step '${step.type}' should have configuration`);
      score -= 2;
    }
  }
  
  // Check for output step (notify or send)
  const hasOutputStep = steps.some(s => 
    ['notify', 'send_sms', 'send_email'].includes(s.type)
  );
  if (!hasOutputStep) {
    issues.push('Workflow has no output step - users will never see results');
    score -= 10;
  }
  
  // Check logical flow
  if (steps.length > 1) {
    const hasDataStep = steps.some(s => 
      ['fetch', 'get_weather', 'get_stock_price', 'ai_analysis', 'monitor_social'].includes(s.type)
    );
    if (!hasDataStep) {
      suggestions.push('Consider adding a data fetching step before the output');
      score -= 3;
    }
  }
  
  return Math.max(0, score);
}

/**
 * Check integration availability (0-20 points)
 */
async function evaluateIntegrations(
  template: PreBuiltTemplate,
  issues: string[],
  suggestions: string[]
): Promise<number> {
  let score = 20;
  
  // Extract integrations mentioned in the template
  const mentionedIntegrations = extractIntegrations(template);
  
  for (const integration of mentionedIntegrations) {
    const normalized = integration.toLowerCase().replace(/[^a-z0-9]/g, '-');
    
    // Check if definitely infeasible
    if (INFEASIBLE_INTEGRATIONS.has(normalized)) {
      issues.push(`Integration '${integration}' is not feasible - no public API available`);
      score -= 10;
      continue;
    }
    
    // Check if known feasible
    if (!FEASIBLE_INTEGRATIONS.has(normalized)) {
      // Check database for custom integrations
      let dbIntegration = await prisma.integrationProvider.findFirst({
        where: {
          OR: [
            { slug: normalized },
            { slug: { contains: normalized, mode: 'insensitive' } },
            { name: { contains: integration, mode: 'insensitive' } },
          ],
          isActive: true,
        },
      });
      
      // If not in database and not infeasible, create a basic provider record
      // This allows templates to use integrations we can create (users will configure credentials)
      if (!dbIntegration && !INFEASIBLE_INTEGRATIONS.has(normalized)) {
        try {
          // Create a basic provider record - users will configure credentials later
          const createdProvider = await createProvider({
            slug: normalized,
            displayName: integration.charAt(0).toUpperCase() + integration.slice(1).replace(/-/g, ' '),
            description: `Integration with ${integration}`,
            connectionMethod: 'api_key', // Default, can be changed later
            icon: '🔌',
            category: 'other',
            capabilities: [],
            dataTypes: [],
            createdBy: 'template-evaluator',
          });
          
          console.log(`[Evaluator] Created integration provider '${integration}' for template evaluation`);
          dbIntegration = {
            slug: createdProvider.slug,
            name: createdProvider.displayName,
          } as any;
        } catch (error) {
          // Provider might already exist (race condition) or creation failed
          console.warn(`[Evaluator] Failed to create integration provider '${integration}':`, error);
        }
      }
      
      if (!dbIntegration) {
        suggestions.push(`Integration '${integration}' may not be available - consider alternatives`);
        score -= 3;
      }
    }
  }
  
  return Math.max(0, score);
}

/**
 * Extract integration names from template
 */
function extractIntegrations(template: PreBuiltTemplate): string[] {
  const integrations: Set<string> = new Set();
  
  // From prompts
  for (const prompt of template.prompts || []) {
    if (prompt.dataType) {
      // Data types often imply integrations
      const dataTypeIntegrations: Record<string, string[]> = {
        'transactions': ['plaid', 'stripe'],
        'social_posts': ['twitter', 'instagram', 'reddit'],
        'calendar_events': ['google-calendar', 'calendar'],
        'emails': ['gmail', 'email'],
        'weather': ['weather'],
        'stocks': ['stocks'],
        'contacts': ['contacts'],
      };
      const implied = dataTypeIntegrations[prompt.dataType] || [];
      implied.forEach(i => integrations.add(i));
    }
    
    // From options
    for (const option of prompt.options || []) {
      if (option.value && typeof option.value === 'string') {
        // Check if option value is an integration name
        if (FEASIBLE_INTEGRATIONS.has(option.value.toLowerCase()) || 
            INFEASIBLE_INTEGRATIONS.has(option.value.toLowerCase())) {
          integrations.add(option.value);
        }
      }
    }
  }
  
  // From workflow steps
  for (const step of template.workflow?.steps || []) {
    const config = step.config || {};
    
    // Check for integration references in config
    for (const [key, value] of Object.entries(config)) {
      if (typeof value === 'string') {
        // Check if value mentions known integrations
        for (const feasible of FEASIBLE_INTEGRATIONS) {
          if (value.toLowerCase().includes(feasible)) {
            integrations.add(feasible);
          }
        }
        for (const infeasible of INFEASIBLE_INTEGRATIONS) {
          if (value.toLowerCase().includes(infeasible)) {
            integrations.add(infeasible);
          }
        }
      }
    }
  }
  
  return Array.from(integrations);
}

/**
 * Generate mock data for integrations
 */
function generateMockIntegrationData(template: PreBuiltTemplate): MockIntegrationData {
  const mockData: MockIntegrationData = {};
  
  // Generate mock data based on template context
  const templateName = (template.name || '').toLowerCase();
  const description = (template.description || '').toLowerCase();
  
  // Stock data
  if (templateName.includes('stock') || description.includes('stock')) {
    mockData.stockData = {
      symbol: 'AAPL',
      price: 178.52,
      change: 2.34,
      changePercent: 1.33,
      high: 180.10,
      low: 176.20,
      volume: 52_000_000,
    };
  }
  
  // Weather data
  if (templateName.includes('weather') || templateName.includes('wear') || description.includes('weather')) {
    mockData.weatherData = {
      location: 'San Francisco, CA',
      temperature: 68,
      condition: 'Partly Cloudy',
      humidity: 65,
      windSpeed: 12,
      forecast: [
        { day: 'Today', high: 72, low: 58, condition: 'Partly Cloudy' },
        { day: 'Tomorrow', high: 75, low: 60, condition: 'Sunny' },
      ],
    };
  }
  
  // Social data
  if (templateName.includes('ex') || templateName.includes('social') || description.includes('social')) {
    mockData.socialData = {
      username: '@example_user',
      posts: [
        { content: 'Just got promoted! 🎉', timestamp: new Date(), likes: 142 },
        { content: 'Beach day with friends', timestamp: new Date(), likes: 89 },
      ],
      followers: 1234,
      following: 567,
    };
  }
  
  // Transaction data
  if (templateName.includes('spend') || templateName.includes('money') || description.includes('transaction')) {
    mockData.transactionData = {
      transactions: [
        { merchant: 'Starbucks', amount: 6.50, category: 'Food & Drink', date: new Date() },
        { merchant: 'Amazon', amount: 45.99, category: 'Shopping', date: new Date() },
        { merchant: 'Netflix', amount: 15.99, category: 'Entertainment', date: new Date() },
      ],
      totalSpent: 68.48,
      topCategory: 'Shopping',
    };
  }
  
  // News/content data
  if (templateName.includes('news') || templateName.includes('dose') || description.includes('news')) {
    mockData.newsData = {
      articles: [
        { title: 'Tech Giants Report Record Earnings', source: 'TechCrunch', url: 'https://example.com' },
        { title: 'New AI Breakthrough Announced', source: 'Wired', url: 'https://example.com' },
      ],
    };
  }
  
  // Birthday/contact data
  if (templateName.includes('birthday') || description.includes('birthday')) {
    mockData.birthdayData = {
      upcomingBirthdays: [
        { name: 'Mom', date: 'January 15', daysAway: 3 },
        { name: 'Best Friend Jake', date: 'January 22', daysAway: 10 },
      ],
    };
  }
  
  // Job/career data
  if (templateName.includes('job') || templateName.includes('career') || description.includes('job')) {
    mockData.jobData = {
      newListings: [
        { title: 'Senior Software Engineer', company: 'Google', location: 'Mountain View', salary: '$180k-$250k' },
        { title: 'Product Manager', company: 'Stripe', location: 'Remote', salary: '$150k-$200k' },
      ],
      savedJobs: 12,
      applicationsThisWeek: 3,
    };
  }
  
  // Relationship/CRM data
  if (templateName.includes('relationship') || templateName.includes('crm') || description.includes('reach out')) {
    mockData.relationshipData = {
      contacts: [
        { name: 'Sarah (Mentor)', lastContact: '2 weeks ago', suggestedAction: 'Congratulate on new role' },
        { name: 'College Friend Mike', lastContact: '1 month ago', suggestedAction: 'Check in' },
      ],
    };
  }
  
  return mockData;
}

/**
 * Evaluate output quality via mock execution (0-20 points)
 */
async function evaluateOutput(
  template: PreBuiltTemplate,
  issues: string[],
  suggestions: string[]
): Promise<{ outputScore: number; mockOutput?: EvaluationResult['mockOutput'] }> {
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      console.error('[Evaluator] ANTHROPIC_API_KEY is not set');
      throw new Error('ANTHROPIC_API_KEY environment variable is required for template evaluation');
    }
    const anthropic = new Anthropic();
    const mockData = generateMockIntegrationData(template);
    
    const prompt = `You are evaluating a prophecy template's output quality.

TEMPLATE:
Name: ${template.name || 'Unnamed'}
Description: ${template.description || 'No description'}
Viral Angle: ${template.viralAngle || 'No viral angle'}

WORKFLOW STEPS:
${JSON.stringify(template.workflow?.steps, null, 2)}

MOCK DATA AVAILABLE:
${JSON.stringify(mockData, null, 2)}

USER INPUTS (simulated):
${template.prompts?.map(p => `- ${p.id || 'unnamed'}: "${p.placeholder || p.defaultValue || 'example_value'}"`).join('\n') || 'No prompts'}

Generate what the actual OUTPUT would look like when this prophecy runs. The output should be:
1. Notification-worthy (something users would screenshot)
2. Personalized with the mock data
3. Actionable or insightful

Return JSON:
{
  "headline": "Brief attention-grabbing headline (max 60 chars)",
  "preview": "2-3 sentence preview that makes user want to engage",
  "items": [
    {"label": "Key point 1", "sublabel": "Detail"},
    {"label": "Key point 2", "sublabel": "Detail"}
  ],
  "qualityScore": 0-100,
  "issues": ["any issues with the output"],
  "isShareable": true/false
}`;

    let response;
    try {
      response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      });
    } catch (apiError) {
      const apiErrorMessage = apiError instanceof Error ? apiError.message : String(apiError);
      // Re-throw with more context
      throw new Error(`Anthropic API call failed: ${apiErrorMessage}`);
    }

    const content = response.content[0];
    if (content.type !== 'text') {
      issues.push('Failed to evaluate output - AI returned non-text');
      return { outputScore: 10 };
    }

    const jsonMatch = content.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      issues.push('Failed to parse output evaluation - no JSON found in response');
      console.error('[Evaluator] No JSON found in AI response. Full response:', content.text.substring(0, 500));
      return { outputScore: 10 };
    }

    let evaluation;
    try {
      evaluation = JSON.parse(jsonMatch[0]);
    } catch (parseError) {
      issues.push('Failed to parse output evaluation - invalid JSON');
      console.error('[Evaluator] JSON parse error:', parseError);
      console.error('[Evaluator] Attempted to parse:', jsonMatch[0].substring(0, 500));
      return { outputScore: 10 };
    }
    
    // Calculate score based on AI evaluation
    let score = Math.round((evaluation.qualityScore || 50) / 5); // 0-20 range
    
    if (!evaluation.isShareable) {
      issues.push('Output is not screenshot-worthy');
      score = Math.min(score, 10);
    }
    
    if (evaluation.issues && evaluation.issues.length > 0) {
      issues.push(...evaluation.issues);
      score -= evaluation.issues.length * 2;
    }
    
    // Validate evaluation structure
    if (!evaluation.headline || !evaluation.preview) {
      issues.push('Output evaluation missing required fields (headline or preview)');
      return { outputScore: 10 };
    }
    
    return {
      outputScore: Math.max(0, Math.min(20, score)),
      mockOutput: {
        headline: evaluation.headline,
        preview: evaluation.preview,
        items: evaluation.items,
      },
    };
  } catch (error) {
    console.error('Output evaluation failed:', error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    
    // Provide more specific error messages
    if (errorMessage.includes('API key') || errorMessage.includes('ANTHROPIC_API_KEY')) {
      issues.push('Could not evaluate output quality: Missing or invalid Anthropic API key');
    } else if (errorMessage.includes('model') || errorMessage.includes('invalid')) {
      issues.push(`Could not evaluate output quality: ${errorMessage}`);
    } else if (errorMessage.includes('rate limit') || errorMessage.includes('429')) {
      issues.push('Could not evaluate output quality: Rate limit exceeded. Please try again later.');
    } else if (errorMessage.includes('timeout') || errorMessage.includes('ETIMEDOUT')) {
      issues.push('Could not evaluate output quality: Request timed out. Please try again.');
    } else {
      issues.push(`Could not evaluate output quality: ${errorMessage}`);
    }
    return { outputScore: 10 };
  }
}

/**
 * Evaluate viral potential (0-15 points)
 */
function evaluateViralPotential(
  template: PreBuiltTemplate,
  issues: string[],
  suggestions: string[]
): number {
  let score = 15;
  
  // Check viral angle exists
  if (!template.viralAngle) {
    issues.push('No viral angle defined');
    score -= 5;
  } else {
    // Check viral angle quality
    const angle = template.viralAngle.toLowerCase();
    
    // Should start with POV: or action verb
    if (!angle.startsWith('pov:') && !angle.match(/^(get|let|never|finally|this|automated|stop|start)/)) {
      suggestions.push('Viral angle should start with "POV:" or an action verb');
      score -= 2;
    }
    
    // Should be short enough for social media
    if (template.viralAngle.length > 80) {
      suggestions.push('Viral angle is too long for social media captions');
      score -= 2;
    }
    
    // Check for emotional hooks
    const emotionalWords = ['never', 'finally', 'stop', 'actually', 'literally', 'obsessed', 'need', 'crazy', 'insane'];
    const hasEmotionalHook = emotionalWords.some(word => angle.includes(word));
    if (!hasEmotionalHook) {
      suggestions.push('Viral angle could use stronger emotional language');
      score -= 1;
    }
  }
  
  // Check name is catchy
  if (template.name && template.name.length > 30) {
    suggestions.push('Template name is too long - should be 2-4 catchy words');
    score -= 2;
  }
  
  // Check description is concise
  if (template.description && template.description.length > 100) {
    suggestions.push('Description is too long - should be one punchy sentence');
    score -= 1;
  }
  
  // Check for emoji in icon
  if (!template.icon || template.icon.length === 0) {
    issues.push('Missing icon emoji');
    score -= 2;
  }
  
  return Math.max(0, score);
}

/**
 * Improve a template based on evaluation feedback
 */
export async function improveTemplate(
  template: PreBuiltTemplate,
  evaluation: EvaluationResult
): Promise<PreBuiltTemplate | null> {
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      console.error('[Evaluator] ANTHROPIC_API_KEY is not set');
      throw new Error('ANTHROPIC_API_KEY environment variable is required for template improvement');
    }
    const anthropic = new Anthropic();
    
    const prompt = `You are improving a prophecy template that failed quality evaluation.

ORIGINAL TEMPLATE:
${JSON.stringify(template, null, 2)}

EVALUATION RESULTS:
Score: ${evaluation.score}/100 (need 70+ to pass)
Breakdown:
- Prompt Quality: ${evaluation.breakdown.promptQuality}/20
- Workflow Feasibility: ${evaluation.breakdown.workflowFeasibility}/25
- Integration Check: ${evaluation.breakdown.integrationCheck}/20
- Output Quality: ${evaluation.breakdown.outputQuality}/20
- Viral Potential: ${evaluation.breakdown.viralPotential}/15

ISSUES:
${evaluation.issues.map(i => `- ${i}`).join('\n')}

SUGGESTIONS:
${evaluation.suggestions.map(s => `- ${s}`).join('\n')}

INFEASIBLE INTEGRATIONS (DO NOT USE):
venmo, cashapp, uber, lyft, doordash, tiktok, snapchat, whatsapp, facebook, linkedin, hinge, bumble, tinder, bank-of-america, chase, wells-fargo

FEASIBLE INTEGRATIONS:
google, gmail, slack, discord, notion, github, spotify, twitter, reddit, instagram, stripe, plaid, twilio, openai, weather, news, stocks, crypto, rss, webhooks, manual, csv

Fix all issues and improve the template. Return the FULL improved template as valid JSON in the exact same format as the original.`;

    let response;
    try {
      response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      });
    } catch (apiError) {
      const apiErrorMessage = apiError instanceof Error ? apiError.message : String(apiError);
      throw new Error(`Anthropic API call failed during template improvement: ${apiErrorMessage}`);
    }

    const content = response.content[0];
    if (content.type !== 'text') {
      console.error('[Evaluator] AI returned non-text content during improvement');
      return null;
    }

    const jsonMatch = content.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('[Evaluator] No JSON found in improvement response. Full response:', content.text.substring(0, 500));
      return null;
    }

    try {
      return JSON.parse(jsonMatch[0]) as PreBuiltTemplate;
    } catch (parseError) {
      console.error('[Evaluator] JSON parse error during improvement:', parseError);
      console.error('[Evaluator] Attempted to parse:', jsonMatch[0].substring(0, 500));
      return null;
    }
  } catch (error) {
    console.error('Template improvement failed:', error);
    return null;
  }
}

/**
 * Evaluate and improve a template until it passes or max attempts reached
 */
export async function evaluateAndImprove(
  template: PreBuiltTemplate
): Promise<{ template: PreBuiltTemplate; evaluation: EvaluationResult; attempts: number } | null> {
  let currentTemplate = template;
  let attempts = 0;
  
  while (attempts < MAX_IMPROVEMENT_ATTEMPTS) {
    attempts++;
    console.log(`[Evaluator] Attempt ${attempts} for template '${currentTemplate.name}'`);
    
    const evaluation = await evaluateTemplate(currentTemplate);
    console.log(`[Evaluator] Score: ${evaluation.score}/100 (${evaluation.passed ? 'PASSED' : 'FAILED'})`);
    
    if (evaluation.passed) {
      return { template: currentTemplate, evaluation, attempts };
    }
    
    if (attempts < MAX_IMPROVEMENT_ATTEMPTS) {
      console.log(`[Evaluator] Improving template... Issues: ${evaluation.issues.join(', ')}`);
      const improved = await improveTemplate(currentTemplate, evaluation);
      
      if (!improved) {
        console.log('[Evaluator] Improvement failed, trying fresh generation');
        return null; // Let caller regenerate from scratch
      }
      
      currentTemplate = improved;
    }
  }
  
  // Log detailed failure information for admin logs
  const finalEvaluation = await evaluateTemplate(currentTemplate);
  console.error(`[Evaluator] Template '${currentTemplate.name}' failed after ${attempts} attempts. Score: ${finalEvaluation.score}/100. Issues: ${finalEvaluation.issues.join('; ')}. Breakdown: ${JSON.stringify(finalEvaluation.breakdown)}`);
  
  return null;
}

/**
 * Template Rotation Service
 * 
 * ALL templates are AI-generated. No hardcoded templates.
 * - Hourly rotation of 20% of templates (configurable)
 * - AI generation of new viral templates
 * - Soft delete with pool for re-activation
 * - Auto-bootstrap when database is empty
 */

import { prisma } from '@/lib/db/prisma';
import { type PreBuiltTemplate } from './index';
import Anthropic from '@anthropic-ai/sdk';
import { evaluateAndImprove, type EvaluationResult, MIN_ACCEPTABLE_SCORE } from './evaluator';
import { getStepRegistrySummary, type TemplateSchema, schemaToTemplate } from './template-schema';

// Maximum attempts to generate an acceptable template
const MAX_GENERATION_ATTEMPTS = 5;

// Default settings
const DEFAULT_SETTINGS = {
  templateCap: 20,           // Max active templates
  rotationPercent: 20,       // Percent to rotate each cycle
  rotationIntervalHours: 1,  // How often to rotate
  enableAutoRotation: true,  // Auto-rotate enabled
  initialTemplateCount: 15,  // Templates to generate on first load
};

// Categories for generation variety
const TEMPLATE_CATEGORIES = ['social', 'money', 'entertainment', 'daily', 'petty', 'career', 'dating'] as const;

/**
 * Get system setting with default fallback
 */
export async function getSystemSetting<T>(key: string, defaultValue: T): Promise<T> {
  const setting = await prisma.systemSetting.findUnique({
    where: { key },
  });
  
  if (!setting) {
    return defaultValue;
  }
  
  return setting.value as T;
}

/**
 * Update system setting
 */
export async function updateSystemSetting(
  key: string, 
  value: unknown, 
  updatedBy: string,
  description?: string
): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key },
    create: {
      key,
      value: value as any,
      description,
      updatedBy,
    },
    update: {
      value: value as any,
      updatedBy,
    },
  });
}

/**
 * Get all rotation settings
 */
export async function getRotationSettings() {
  const [cap, percent, interval, enabled] = await Promise.all([
    getSystemSetting('template_cap', DEFAULT_SETTINGS.templateCap),
    getSystemSetting('rotation_percent', DEFAULT_SETTINGS.rotationPercent),
    getSystemSetting('rotation_interval_hours', DEFAULT_SETTINGS.rotationIntervalHours),
    getSystemSetting('enable_auto_rotation', DEFAULT_SETTINGS.enableAutoRotation),
  ]);

  return {
    templateCap: cap,
    rotationPercent: percent,
    rotationIntervalHours: interval,
    enableAutoRotation: enabled,
  };
}

/**
 * Initialize templates via AI generation when database is empty
 * This replaces hardcoded templates with fully AI-generated ones
 * Also seeds built-in templates from schema definitions
 */
export async function initializeDynamicTemplates(): Promise<number> {
  // First, seed built-in templates from schemas (these are always available)
  const { getAllTemplatesFromSchemas } = await import('./template-schema');
  const schemaTemplates = getAllTemplatesFromSchemas();
  
  let seededCount = 0;
  for (const template of schemaTemplates) {
    try {
      await prisma.dynamicTemplate.upsert({
        where: { templateId: template.templateId },
        create: {
          templateId: template.templateId,
          name: template.name,
          description: template.description,
          category: template.category,
          icon: template.icon,
          sfSymbol: template.sfSymbol,
          viralAngle: template.viralAngle || null,
          promptsJson: template.promptsJson as any,
          workflowJson: template.workflowJson as any,
          isActive: true,
          isBuiltIn: true,
          isWorldwide: template.isWorldwide,
          activatedAt: new Date(),
          // Note: createdByUserId is nullable, no need to set it for built-in templates
        },
        update: {
          name: template.name,
          description: template.description,
          promptsJson: template.promptsJson as any,
          workflowJson: template.workflowJson as any,
          isActive: true,
          isBuiltIn: true,
          isWorldwide: template.isWorldwide,
        },
      });
      seededCount++;
    } catch (error) {
      console.error(`[TemplateRotation] Failed to seed ${template.name}:`, error);
    }
  }
  
  if (seededCount > 0) {
    console.log(`[TemplateRotation] Seeded/updated ${seededCount} built-in templates from schemas`);
  }
  
  // Check if we already have templates (including the ones we just seeded)
  const existingCount = await prisma.dynamicTemplate.count();
  if (existingCount > schemaTemplates.length) {
    // We have more than just the built-in templates, so AI generation already happened
    console.log(`[TemplateRotation] Already have ${existingCount} templates (including ${seededCount} built-in), skipping AI generation`);
    return seededCount;
  }
  
  // If we only have built-in templates (or none), proceed with AI generation
  if (existingCount === seededCount && seededCount > 0) {
    console.log(`[TemplateRotation] Only have built-in templates, proceeding with AI generation...`);
  }

  console.log('[TemplateRotation] No templates found, generating initial set via AI...');
  
  // Check if initialization is already in progress
  const initInProgress = await getSystemSetting('template_init_in_progress', false);
  if (initInProgress) {
    console.log('[TemplateRotation] Initialization already in progress, skipping');
    return 0;
  }

  // Mark initialization as in progress
  await updateSystemSetting('template_init_in_progress', true, 'system', 'Template initialization flag');

  try {
    const targetCount = DEFAULT_SETTINGS.initialTemplateCount;
    let created = 0;
    let evaluated = 0;
    let passed = 0;
    let failed = 0;
    let totalScore = 0;
    const existingNames: string[] = [];
    
    // Generate templates with variety across categories and complexity
    for (let i = 0; i < targetCount; i++) {
      // Rotate through categories for variety
      const category = TEMPLATE_CATEGORIES[i % TEMPLATE_CATEGORIES.length];
      
      // Try to generate and evaluate an acceptable template
      const result = await generateAndEvaluateTemplate(existingNames, category);
      evaluated++;
      
      if (result) {
        // result.template is now a PreBuiltTemplate (converted from schema)
        // But we need to get the full converted template with auto-generated prompts
        // The schema was already converted in generateViralTemplate, so we can use it directly
        const fullTemplate = result.template; // Already converted from schema
        
        await prisma.dynamicTemplate.create({
          data: {
            templateId: fullTemplate.id,
            name: fullTemplate.name,
            description: fullTemplate.description,
            category: fullTemplate.category,
            icon: fullTemplate.icon || '🔮',
            sfSymbol: fullTemplate.sfSymbol || 'sparkles',
            viralAngle: fullTemplate.viralAngle || null,
            promptsJson: fullTemplate.prompts as any,
            workflowJson: fullTemplate.workflow as any,
            isActive: true,
            isBuiltIn: false,
            generatedByAi: true,
            generatedAt: new Date(),
            activatedAt: new Date(),
            // Note: createdByUserId is nullable for AI-generated templates
            // Evaluation fields (PROPERLY STORED)
            evaluationScore: result.evaluation.score,
            evaluationPassed: result.evaluation.passed,
            evaluationAttempts: result.attempts,
            evaluationBreakdown: result.evaluation.breakdown as any,
            evaluationIssues: result.evaluation.issues as any,
            evaluationSuggestions: result.evaluation.suggestions as any,
            evaluationMockOutput: result.evaluation.mockOutput as any,
            evaluatedAt: new Date(),
            evaluatedBy: 'system',
            // Keep generationPrompt for backward compatibility
            generationPrompt: JSON.stringify({
              score: result.evaluation.score,
              attempts: result.attempts,
              breakdown: result.evaluation.breakdown,
            }),
          },
        });
        existingNames.push(result.template.name);
        created++;
        passed++;
        totalScore += result.evaluation.score;
        const viralScore = result.evaluation.breakdown.viralPotential || 0;
        console.log(`[TemplateRotation] Generated template ${created}/${targetCount}: ${result.template.name} (score: ${result.evaluation.score}/100, viral: ${viralScore}/15, attempts: ${result.attempts})`);
      } else {
        // Don't save failed templates - they're not needed if they don't pass evaluation
        failed++;
        console.error(`[TemplateRotation] Failed to generate acceptable template for slot ${i + 1}/${targetCount} (category: ${category}) - template discarded (did not meet quality threshold of ${MIN_ACCEPTABLE_SCORE}/100)`);
      }
      
      // Small delay between generations to avoid rate limits
      if (i < targetCount - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    // Update evaluation metrics
    const avgScore = evaluated > 0 ? totalScore / evaluated : 0;
    await updateSystemSetting('template_evaluation_total_count', 
      (await getSystemSetting('template_evaluation_total_count', 0)) + evaluated, 
      'system', 
      'Total template evaluations');
    await updateSystemSetting('template_evaluation_pass_count', 
      (await getSystemSetting('template_evaluation_pass_count', 0)) + passed, 
      'system', 
      'Passed template evaluations');
    await updateSystemSetting('template_evaluation_fail_count', 
      (await getSystemSetting('template_evaluation_fail_count', 0)) + failed, 
      'system', 
      'Failed template evaluations');
    await updateSystemSetting('template_evaluation_last_updated', new Date().toISOString(), 
      'system', 
      'Last evaluation metrics update');

    console.log(`[TemplateRotation] Initialization complete. Generated ${created} templates (${passed} passed, ${failed} failed, avg score: ${avgScore.toFixed(1)}/100).`);
    return created;
  } finally {
    // Mark initialization as complete
    await updateSystemSetting('template_init_in_progress', false, 'system', 'Template initialization flag');
  }
}

/**
 * Extract viral potential score from evaluation breakdown
 */
function getViralPotentialScore(template: { evaluationBreakdown?: unknown }): number {
  if (!template.evaluationBreakdown) return 0;
  const breakdown = template.evaluationBreakdown as { viralPotential?: number };
  return breakdown?.viralPotential ?? 0;
}

/**
 * Generate a template and evaluate it until it passes or max attempts reached
 */
async function generateAndEvaluateTemplate(
  existingNames: string[],
  preferredCategory?: string
): Promise<{ template: PreBuiltTemplate; evaluation: EvaluationResult; attempts: number } | null> {
  let totalAttempts = 0;
  
  while (totalAttempts < MAX_GENERATION_ATTEMPTS) {
    totalAttempts++;
    console.log(`[TemplateRotation] Generation attempt ${totalAttempts}/${MAX_GENERATION_ATTEMPTS}`);
    
    try {
      // Generate a new template
      const template = await generateViralTemplate(existingNames, preferredCategory);
      
      if (!template) {
        console.log('[TemplateRotation] AI returned null template, retrying...');
        continue;
      }
      
      console.log(`[TemplateRotation] Generated: "${template.name}" - evaluating...`);
      
      // Evaluate and potentially improve it
      const result = await evaluateAndImprove(template);
      
      if (result) {
        console.log(`[TemplateRotation] Template passed evaluation with score ${result.evaluation.score}/100`);
        return {
          template: result.template,
          evaluation: result.evaluation,
          attempts: totalAttempts + result.attempts - 1, // Total attempts across generation + improvement
        };
      }
      
      console.log('[TemplateRotation] Template failed evaluation, regenerating from scratch...');
    } catch (err) {
      console.error(`[TemplateRotation] Error in generation attempt ${totalAttempts}:`, err);
    }
    
    // Delay before next attempt
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  console.error(`[TemplateRotation] Failed to generate acceptable template after ${totalAttempts} attempts`);
  return null;
}

// Complexity levels for variety
const COMPLEXITY_LEVELS = ['simple', 'intermediate', 'power'] as const;

// Template themes for 18-30 year olds
const TEMPLATE_THEMES = [
  'career_hustle',      // Job hunting, side gigs, networking
  'social_life',        // Dating, friendships, events
  'content_creator',    // Social media, personal brand
  'money_moves',        // Investing, saving, deals
  'self_improvement',   // Habits, learning, fitness
  'entertainment',      // Music, shows, games
  'nostalgia',          // Memories, throwbacks
  'productivity',       // Focus, organization
  'relationship',       // Dating, breakups, friendships
  'fomo_killer',        // Events, drops, releases
] as const;

/**
 * Generate a new viral template using AI
 */
export async function generateViralTemplate(
  existingNames: string[],
  preferredCategory?: string
): Promise<PreBuiltTemplate | null> {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('[Rotation] ANTHROPIC_API_KEY is not set');
    throw new Error('ANTHROPIC_API_KEY environment variable is required for template generation');
  }
  const anthropic = new Anthropic();
  
  // Randomly select complexity and theme for variety
  const complexity = COMPLEXITY_LEVELS[Math.floor(Math.random() * COMPLEXITY_LEVELS.length)];
  const theme = TEMPLATE_THEMES[Math.floor(Math.random() * TEMPLATE_THEMES.length)];
  const category = preferredCategory || 
    TEMPLATE_CATEGORIES[Math.floor(Math.random() * TEMPLATE_CATEGORIES.length)];

  // Get available step types from registry
  const stepRegistry = getStepRegistrySummary();
  const stepTypesList = stepRegistry.allIds.join(', ');
  const stepTypesByCategory = Object.entries(stepRegistry.byCategory)
    .map(([cat, steps]) => `\n${cat.toUpperCase()}:\n${steps.map(s => `  - ${s.id}: ${s.name} - ${s.description}`).join('\n')}`)
    .join('\n');

  const prompt = `You are creating a viral automation template for 18-30 year olds. This is NOT a boring enterprise tool - it's a consumer app where the output must be screenshot-worthy and shareable.

TARGET AUDIENCE: Gen Z and young millennials who:
- Live on their phones
- Love sharing interesting content
- Want to look smart/ahead of trends
- Care about career growth, dating, money, and social status

EXISTING TEMPLATES (create something DIFFERENT):
${existingNames.map(n => `- ${n}`).join('\n')}

REQUIREMENTS FOR THIS TEMPLATE:
- Category: ${category}
- Theme: ${theme}
- Complexity: ${complexity}
${complexity === 'simple' ? '  → 1-2 steps, easy to understand, quick value' : ''}
${complexity === 'intermediate' ? '  → 3-4 steps, combines multiple data sources, richer output' : ''}
${complexity === 'power' ? '  → 4-6 steps, impressive multi-source analysis, "how did it do that?" factor' : ''}

INSPIRATION FROM POPULAR AUTOMATIONS (but make it B2C and fun):

SIMPLE EXAMPLES:
- "Spotify Wrapped but weekly" - AI analyzes your listening and roasts your taste
- "Screenshot your Uber rating" - tracks changes, alerts when it drops
- "Venmo request reminder" - pings friends who owe you money

INTERMEDIATE EXAMPLES:
- "Concert ticket sniper" - monitors prices across sites, alerts when deals drop
- "Side hustle optimizer" - tracks gig economy rates across apps
- "Rent deal finder" - scrapes listings, AI scores them, alerts on gems
- "Interview prep bot" - researches company before your interview, sends brief

POWER USER EXAMPLES:
- "Personal CRM" - tracks all your relationships, reminds you to reach out, suggests conversation starters based on their recent posts
- "Content idea engine" - analyzes trending topics in your niche, competitor content, generates ideas with hooks
- "Money moves dashboard" - aggregates all accounts, tracks net worth, AI financial advice weekly
- "Job market pulse" - monitors dream companies, alerts on openings, auto-researches team
- "Dating app optimizer" - A/B tests your photos across apps, tracks match rates

OUTPUT MUST BE SHAREABLE:
- The notification/output should be something users want to screenshot
- Include specific numbers, insights, or recommendations
- Make it feel personalized and "wow, it knows me"
- Humor and personality > corporate and boring

AVAILABLE STEP TYPES (use these exact IDs):
${stepTypesByCategory}

Return ONLY valid JSON in the SCHEMA FORMAT:
{
  "metadata": {
    "templateId": "kebab-case-id",
    "name": "Catchy Name (2-4 words)",
    "description": "One punchy sentence (max 80 chars)",
    "category": "${category}",
    "icon": "single relevant emoji",
    "sfSymbol": "appropriate.sf.symbol",
    "viralAngle": "The TikTok caption that makes people download (POV: ... or action verb)",
    "isWorldwide": true
  },
  "schedule": {
    "triggerType": "schedule",
    "scheduleDefault": "0 8 * * *"
  },
  "steps": [
    {
      "stepId": "get_weather",
      "config": {}
    },
    {
      "stepId": "ai_generate",
      "config": {
        "prompt": "Generate something based on {{weather_data}}"
      }
    },
    {
      "stepId": "notify"
    }
  ],
  "customPrompts": [
    {
      "key": "custom_field",
      "label": "Custom Field",
      "type": "select",
      "options": ["Option 1", "Option 2"],
      "required": true
    }
  ]
}

CRITICAL RULES:
1. Use stepId from the AVAILABLE STEP TYPES list above (e.g., "get_weather", "ai_generate", "notify")
2. For steps that need user input, add customPrompts (most prompts auto-generated from step registry)
3. Use {{variable_name}} in prompts/configs to reference custom prompts
4. Keep customPrompts minimal - only add prompts NOT covered by step registry
5. For AI steps, include the full prompt in config.prompt
6. For conditional steps, use config.conditional: true

VIRAL ANGLE MUST BE:
- Under 60 characters
- Start with "POV:" or an action verb
- Sound like something you'd caption a TikTok with
- Make people think "wait I need this"

Examples:
- "Automated my entire job search 💀"
- "This AI knows my music taste better than my friends"
- "POV: You're getting paid to sleep on deals"`;

  // Add example of the exact output format based on complexity
  const exampleSuffix = complexity === 'power' ? `

POWER USER TEMPLATE EXAMPLE (SCHEMA FORMAT - for reference, don't copy):
{
  "metadata": {
    "templateId": "relationship-pulse",
    "name": "Relationship Pulse",
    "description": "AI tracks your important relationships and tells you who to reach out to",
    "category": "social",
    "icon": "💫",
    "sfSymbol": "person.2.circle.fill",
    "viralAngle": "POV: An AI manages your friendships better than you",
    "isWorldwide": true
  },
  "schedule": {
    "triggerType": "schedule",
    "scheduleDefault": "0 19 * * 0"
  },
  "steps": [
    {
      "stepId": "scrape_twitter",
      "config": {
        "query": "{{contacts}}"
      }
    },
    {
      "stepId": "ai_analysis",
      "config": {
        "goal": "Analyze who you haven't talked to, rank by importance and recent events in their life"
      }
    },
    {
      "stepId": "ai_generate",
      "config": {
        "prompt": "Generate personalized conversation starters based on their recent posts/life events for: {{contacts}}"
      }
    },
    {
      "stepId": "notify"
    }
  ],
  "customPrompts": [
    {
      "key": "contacts",
      "label": "Who are your 10 most important people?",
      "type": "text",
      "placeholder": "Mom, best friend Jake, mentor Sarah...",
      "required": true
    },
    {
      "key": "frequency",
      "label": "How often should you reach out?",
      "type": "select",
      "options": ["weekly", "biweekly"],
      "required": true
    }
  ]
}` : '';

  try {
    const fullPrompt = prompt + exampleSuffix;
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2000,
      messages: [{ role: 'user', content: fullPrompt }],
    });

    const content = response.content[0];
    if (content.type !== 'text') {
      console.error('[Rotation] AI response was not text type:', content.type);
      return null;
    }

    // Extract JSON from response
    const jsonMatch = content.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('[Rotation] No JSON found in AI response. Response preview:', content.text.substring(0, 200));
      return null;
    }

    let templateSchema: TemplateSchema;
    try {
      templateSchema = JSON.parse(jsonMatch[0]) as TemplateSchema;
    } catch (parseError) {
      console.error('[Rotation] Failed to parse JSON from AI response:', parseError);
      console.error('[Rotation] JSON snippet:', jsonMatch[0].substring(0, 500));
      return null;
    }
    
    // Validate required fields
    if (!templateSchema.metadata?.templateId || !templateSchema.metadata?.name || !templateSchema.steps || !Array.isArray(templateSchema.steps)) {
      console.error('[Rotation] Invalid template schema from AI. Missing fields:', {
        hasMetadata: !!templateSchema.metadata,
        hasTemplateId: !!templateSchema.metadata?.templateId,
        hasName: !!templateSchema.metadata?.name,
        hasSteps: !!templateSchema.steps,
        stepsIsArray: Array.isArray(templateSchema.steps),
      });
      return null;
    }

    // Convert schema to PreBuiltTemplate format (for compatibility with existing evaluator)
    // The schema converter will auto-generate prompts from step registry
    const fullTemplate = schemaToTemplate(templateSchema);
    
    // Convert to PreBuiltTemplate format for backward compatibility
    const preBuiltTemplate: PreBuiltTemplate = {
      id: fullTemplate.templateId,
      name: fullTemplate.name,
      description: fullTemplate.description,
      category: fullTemplate.category as PreBuiltTemplate['category'],
      icon: fullTemplate.icon,
      sfSymbol: fullTemplate.sfSymbol,
      viralAngle: fullTemplate.viralAngle || '',
      prompts: (fullTemplate.promptsJson as any[]).map((p: any) => ({
        id: p.key,
        type: p.type as any,
        label: p.label,
        placeholder: p.placeholder,
        required: p.required || false,
        defaultValue: p.defaultValue,
        options: p.options?.map((opt: string) => ({ value: opt, label: opt })),
      })),
      workflow: {
        triggerType: fullTemplate.workflowJson.triggerType as 'schedule' | 'event',
        scheduleDefault: fullTemplate.workflowJson.scheduleDefault,
        steps: fullTemplate.workflowJson.steps.map(s => ({
          type: s.type,
          config: s.config,
        })),
      },
    };

    return preBuiltTemplate;
  } catch (error) {
    console.error('[Rotation] AI generation failed:', error);
    if (error instanceof Error) {
      console.error('[Rotation] Error stack:', error.stack);
    }
    return null;
  }
}

/**
 * Perform template rotation
 * Returns details about what was rotated
 */
export async function rotateTemplates(
  triggeredBy: string,
  options?: {
    forcePercent?: number;
    skipGeneration?: boolean;
  }
): Promise<{
  success: boolean;
  rotatedOut: string[];
  rotatedIn: string[];
  generated: string[];
  totalActive: number;
  error?: string;
}> {
  try {
    const settings = await getRotationSettings();
    const rotationPercent = options?.forcePercent ?? settings.rotationPercent;

    // Get currently active templates
    const activeTemplates = await prisma.dynamicTemplate.findMany({
      where: { isActive: true },
      orderBy: { activatedAt: 'asc' }, // Oldest first for fair rotation
    });

    // Calculate how many to rotate
    const toRotateCount = Math.max(1, Math.floor(activeTemplates.length * (rotationPercent / 100)));

    // Select templates to deactivate (oldest activations, prefer non-built-in)
    const toDeactivate = activeTemplates
      .sort((a, b) => {
        // Prefer rotating out non-built-in templates
        if (a.isBuiltIn !== b.isBuiltIn) return a.isBuiltIn ? 1 : -1;
        // Then by oldest activation
        return (a.activatedAt?.getTime() || 0) - (b.activatedAt?.getTime() || 0);
      })
      .slice(0, toRotateCount);

    const rotatedOutIds = toDeactivate.map(t => t.templateId);

    // Deactivate selected templates
    await prisma.dynamicTemplate.updateMany({
      where: { templateId: { in: rotatedOutIds } },
      data: {
        isActive: false,
        deactivatedAt: new Date(),
        rotationCount: { increment: 1 },
      },
    });

    // Get inactive templates that weren't just deactivated (pool for rotation in)
    const inactivePool = await prisma.dynamicTemplate.findMany({
      where: {
        isActive: false,
        templateId: { notIn: rotatedOutIds },
      },
      orderBy: { rotationCount: 'asc' }, // Prefer templates that haven't been rotated much
    });

    // Determine how many to activate from pool vs generate new
    const toActivateFromPool = Math.min(inactivePool.length, toRotateCount);
    const toGenerate = options?.skipGeneration ? 0 : toRotateCount - toActivateFromPool;

    // Activate from pool
    const poolToActivate = inactivePool.slice(0, toActivateFromPool);
    const rotatedInIds: string[] = [];

    for (const template of poolToActivate) {
      await prisma.dynamicTemplate.update({
        where: { id: template.id },
        data: {
          isActive: true,
          activatedAt: new Date(),
          rotationCount: { increment: 1 },
        },
      });
      rotatedInIds.push(template.templateId);
    }

    // Generate new templates if needed
    const generatedIds: string[] = [];
    if (toGenerate > 0) {
      const existingNames = await prisma.dynamicTemplate.findMany({
        select: { name: true },
      });
      const namesList = existingNames.map(t => t.name);

      for (let i = 0; i < toGenerate; i++) {
        const newTemplate = await generateViralTemplate(namesList);
        if (newTemplate) {
          // Ensure unique ID
          const uniqueId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          
          // Evaluate the new template before saving
          const { evaluateAndImprove } = await import('./evaluator');
          const evaluationResult = await evaluateAndImprove(newTemplate);
          
          if (evaluationResult && evaluationResult.evaluation.passed) {
            await prisma.dynamicTemplate.create({
              data: {
                templateId: uniqueId,
                name: evaluationResult.template.name,
                description: evaluationResult.template.description,
                category: evaluationResult.template.category,
                icon: evaluationResult.template.icon || '🔮',
                sfSymbol: evaluationResult.template.sfSymbol || 'sparkles',
                viralAngle: evaluationResult.template.viralAngle || null,
                promptsJson: evaluationResult.template.prompts as any,
                workflowJson: evaluationResult.template.workflow as any,
                isActive: true,
                isBuiltIn: false,
                activatedAt: new Date(),
                generatedByAi: true,
                generatedAt: new Date(),
                // Store evaluation data
                evaluationScore: evaluationResult.evaluation.score,
                evaluationPassed: evaluationResult.evaluation.passed,
                evaluationAttempts: evaluationResult.attempts,
                evaluationBreakdown: evaluationResult.evaluation.breakdown as any,
                evaluationIssues: evaluationResult.evaluation.issues as any,
                evaluationSuggestions: evaluationResult.evaluation.suggestions as any,
                evaluationMockOutput: evaluationResult.evaluation.mockOutput as any,
                evaluatedAt: new Date(),
                evaluatedBy: 'system',
              },
            });
            
            const viralScore = evaluationResult.evaluation.breakdown.viralPotential || 0;
            console.log(`[TemplateRotation] Generated and activated template "${evaluationResult.template.name}" (score: ${evaluationResult.evaluation.score}/100, viral: ${viralScore}/15)`);
            generatedIds.push(uniqueId);
            namesList.push(evaluationResult.template.name); // Avoid duplicates in same batch
          } else {
            console.warn(`[TemplateRotation] Generated template "${newTemplate.name}" failed evaluation, skipping`);
          }
        }
      }
    }

    // Count final active
    const totalActive = await prisma.dynamicTemplate.count({
      where: { isActive: true },
    });

    // Log the rotation
    await prisma.templateRotationLog.create({
      data: {
        triggeredBy,
        rotatedOut: rotatedOutIds,
        rotatedIn: rotatedInIds,
        generated: generatedIds,
        rotationPercent,
        totalActive,
      },
    });

    return {
      success: true,
      rotatedOut: rotatedOutIds,
      rotatedIn: rotatedInIds,
      generated: generatedIds,
      totalActive,
    };
  } catch (error) {
    console.error('[Rotation] Failed:', error);
    return {
      success: false,
      rotatedOut: [],
      rotatedIn: [],
      generated: [],
      totalActive: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Get active templates for display (used by mobile API)
 * Prioritizes templates with highest viral potential
 */
export async function getActiveTemplates(): Promise<Array<{
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  sfSymbol: string;
  viralAngle: string | null;
  prompts: unknown[];
  workflow: unknown;
}>> {
  const templates = await prisma.dynamicTemplate.findMany({
    where: { isActive: true },
    // Don't use orderBy here - we'll sort in memory to prioritize viral potential
  });

  // Sort by: built-in first, then by viral potential (desc), then by usage count
  const sorted = templates.sort((a, b) => {
    // Built-in templates always come first
    if (a.isBuiltIn !== b.isBuiltIn) return a.isBuiltIn ? -1 : 1;
    
    // Then sort by viral potential score (highest first)
    const aViral = getViralPotentialScore(a);
    const bViral = getViralPotentialScore(b);
    if (aViral !== bViral) return bViral - aViral;
    
    // Finally by usage count
    return (b.usageCount || 0) - (a.usageCount || 0);
  });

  return sorted.map(t => ({
    id: t.templateId,
    name: t.name,
    description: t.description,
    category: t.category,
    icon: t.icon,
    sfSymbol: t.sfSymbol,
    viralAngle: t.viralAngle,
    prompts: t.promptsJson as unknown[],
    workflow: t.workflowJson,
  }));
}

/**
 * Increment usage count when a template is used
 */
export async function trackTemplateUsage(templateId: string): Promise<void> {
  await prisma.dynamicTemplate.updateMany({
    where: { templateId },
    data: { usageCount: { increment: 1 } },
  });
}

/**
 * Get rotation history
 */
export async function getRotationHistory(limit = 20) {
  return prisma.templateRotationLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'crypto';

const customizeSchema = z.object({
  request: z.string().min(3).max(2000),
  // If true, just preview changes without applying them
  previewOnly: z.boolean().optional().default(false),
});

interface ProphecyStep {
  id: string;
  stepName: string;
  description: string | null;
  stepOrder: number;
  code: string;
  language: string;
}

interface ProphecySettings {
  templateId?: string;
  userValues?: Record<string, string>;
  icon?: string;
  createdFrom?: string;
  customizations?: string[];
  customized?: boolean;
}

interface StepChange {
  action: 'add' | 'modify' | 'remove';
  stepName: string;
  description: string;
  // For add/modify
  code?: string;
  // For add - where to insert
  insertAfter?: string;
}

interface CustomizationResult {
  summary: string;
  changes: StepChange[];
  newSteps?: Array<{
    stepName: string;
    description: string;
    code: string;
    language: string;
    insertAfter?: string;
  }>;
  modifiedSteps?: Array<{
    stepId: string;
    stepName: string;
    description: string;
    code: string;
  }>;
  warnings?: string[];
}

/**
 * Use AI to understand the customization request and generate changes
 */
async function analyzeCustomization(
  prophecyName: string,
  prophecyDescription: string,
  existingSteps: ProphecyStep[],
  customizationRequest: string
): Promise<CustomizationResult> {
  const anthropic = new Anthropic();
  
  const stepsDescription = existingSteps.map((s, i) => 
    `${i + 1}. "${s.stepName}" - ${s.description || 'No description'}\n   Code preview: ${s.code.slice(0, 200)}...`
  ).join('\n');
  
  const systemPrompt = `You are an AI that helps customize prophecy automations. You understand the existing workflow and can add, modify, or remove steps based on user requests.

## CURRENT PROPHECY
Name: "${prophecyName}"
Description: "${prophecyDescription}"

## EXISTING STEPS
${stepsDescription}

## YOUR CAPABILITIES
You can:
1. ADD new steps (AI generation, API calls, data transformations, notifications)
2. MODIFY existing steps (change prompts, add features, adjust logic)
3. REMOVE steps the user doesn't want

## CODE GENERATION RULES

When generating step code, you have access to these sandbox functions:
- \`getStepData('Step Name')\` - Get output from a previous step
- \`callAI({ prompt: string, model?: string })\` - Call AI to generate content
- \`sendEmail({ to, subject, body })\` - Send an email
- \`fetch(url, options)\` - Make HTTP requests to APIs
- \`console.log()\` - Log for debugging

For AI image generation, use the AI model that supports it:
\`\`\`javascript
const result = await callAI({
  prompt: 'Generate an image of...',
  model: 'image-generation', // This routes to an image-capable model
  outputType: 'image'
});
// result.imageUrl contains the generated image
\`\`\`

For regular AI text generation:
\`\`\`javascript
const result = await callAI({
  prompt: 'Your prompt here...'
});
// result.text contains the response
\`\`\`

## RESPONSE FORMAT (JSON only)

{
  "summary": "Brief user-friendly summary of changes",
  "changes": [
    {
      "action": "add|modify|remove",
      "stepName": "Name of step",
      "description": "What this change does",
      "code": "// JavaScript code for the step (for add/modify)",
      "insertAfter": "Name of step to insert after (for add)"
    }
  ],
  "warnings": ["Any warnings about limitations or things the user should know"]
}

## IMPORTANT
- Keep code simple and focused
- Use getStepData() to access previous step outputs
- Always return valid JSON
- Don't hardcode specific AI providers in user-facing descriptions`;

  const userMessage = `User wants to customize their prophecy with this request:

"${customizationRequest}"

Analyze the request and generate the necessary changes. Be helpful and creative, but stay within the sandbox capabilities.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      throw new Error('No text response from AI');
    }
    
    // Parse JSON from response
    let jsonStr = textBlock.text.trim();
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```json?\n?/, '').replace(/\n?```$/, '');
    }
    
    return JSON.parse(jsonStr);
  } catch (error) {
    console.error('AI customization analysis failed:', error);
    return {
      summary: 'Unable to process customization request',
      changes: [],
      warnings: ['Please try rephrasing your request or be more specific about what you want to change.'],
    };
  }
}

/**
 * POST /api/mobile/prophecies/[id]/customize
 * 
 * Customizes an existing prophecy using natural language.
 * Allows users to "break out" of templates and add custom functionality.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const body = await req.json();
    const { request: customizationRequest, previewOnly } = customizeSchema.parse(body);

    // Get the prophecy with steps
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { userId: auth.userId },
            },
          },
        },
        steps: {
          where: { isEnabled: true },
          orderBy: { stepOrder: 'asc' },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check user has access
    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Analyze the customization request
    const result = await analyzeCustomization(
      prophecy.name,
      prophecy.description || '',
      prophecy.steps.map(s => ({
        id: s.id,
        stepName: s.stepName,
        description: s.description,
        stepOrder: s.stepOrder,
        code: s.code,
        language: s.language,
      })),
      customizationRequest
    );

    // If preview only, return the proposed changes
    if (previewOnly) {
      return NextResponse.json({
        preview: true,
        summary: result.summary,
        changes: result.changes.map(c => ({
          action: c.action,
          stepName: c.stepName,
          description: c.description,
        })),
        warnings: result.warnings,
      });
    }

    // Apply the changes
    const appliedChanges: string[] = [];
    const settings = prophecy.settings as ProphecySettings | null;

    // Get current version for step creation
    const currentVersion = await prisma.prophecyVersion.findFirst({
      where: { prophecyId, status: 'published' },
      orderBy: { createdAt: 'desc' },
    });

    for (const change of result.changes) {
      if (change.action === 'add' && change.code) {
        // Find the step to insert after
        let insertOrder = prophecy.steps.length;
        if (change.insertAfter) {
          const afterStep = prophecy.steps.find(s => s.stepName === change.insertAfter);
          if (afterStep) {
            insertOrder = afterStep.stepOrder + 1;
            // Shift existing steps
            await prisma.prophecyStep.updateMany({
              where: {
                prophecyId,
                stepOrder: { gte: insertOrder },
              },
              data: {
                stepOrder: { increment: 1 },
              },
            });
          }
        }

        // Create the new step
        await prisma.prophecyStep.create({
          data: {
            id: randomUUID(),
            prophecyId,
            prophecyVersionId: currentVersion?.id,
            stepName: change.stepName,
            description: change.description,
            stepOrder: insertOrder,
            code: change.code,
            language: 'javascript',
            isEnabled: true,
            validationStatus: 'untested',
            updatedAt: new Date(),
          },
        });
        
        appliedChanges.push(`Added step: ${change.stepName}`);
      }
      
      if (change.action === 'modify' && change.code) {
        const existingStep = prophecy.steps.find(s => s.stepName === change.stepName);
        if (existingStep) {
          await prisma.prophecyStep.update({
            where: { id: existingStep.id },
            data: {
              code: change.code,
              description: change.description,
              updatedAt: new Date(),
              validationStatus: 'untested',
            },
          });
          appliedChanges.push(`Modified step: ${change.stepName}`);
        }
      }
      
      if (change.action === 'remove') {
        const stepToRemove = prophecy.steps.find(s => s.stepName === change.stepName);
        if (stepToRemove) {
          await prisma.prophecyStep.update({
            where: { id: stepToRemove.id },
            data: { isEnabled: false },
          });
          appliedChanges.push(`Removed step: ${change.stepName}`);
        }
      }
    }

    // Update prophecy settings to track customizations
    const customizations = settings?.customizations || [];
    customizations.push(`${new Date().toISOString()}: ${customizationRequest}`);

    await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        settings: {
          ...settings,
          customizations,
          // Mark as customized (no longer pure template)
          customized: true,
        },
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      summary: result.summary,
      appliedChanges,
      warnings: result.warnings,
      // Suggest running to test
      nextAction: {
        id: 'test_run',
        label: 'Test Your Changes',
        icon: 'play.fill',
      },
    });
  } catch (error) {
    console.error('Error customizing prophecy:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request format' },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/mobile/prophecies/[id]/customize
 * 
 * Returns suggestions for customizing this prophecy based on its type.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;

    // Get the prophecy
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { userId: auth.userId },
            },
          },
        },
        steps: {
          where: { isEnabled: true },
          orderBy: { stepOrder: 'asc' },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const settings = prophecy.settings as ProphecySettings | null;
    const templateId = settings?.templateId;

    // Generate contextual suggestions based on the prophecy
    const suggestions = generateSuggestions(prophecy.name, prophecy.steps.map(s => s.stepName), templateId);

    return NextResponse.json({
      prophecyName: prophecy.name,
      currentSteps: prophecy.steps.map(s => ({
        name: s.stepName,
        description: s.description,
      })),
      suggestions,
      // Track if already customized
      isCustomized: settings?.customized || false,
      customizationHistory: settings?.customizations || [],
    });
  } catch (error) {
    console.error('Error getting customization options:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * Generate smart suggestions based on the prophecy type
 */
function generateSuggestions(
  prophecyName: string,
  stepNames: string[],
  templateId?: string
): Array<{ id: string; label: string; description: string; icon: string }> {
  const suggestions: Array<{ id: string; label: string; description: string; icon: string }> = [];
  const nameLower = prophecyName.toLowerCase();
  
  // Weather/outfit suggestions
  if (nameLower.includes('wear') || nameLower.includes('outfit') || templateId === 'what-to-wear') {
    if (!stepNames.some(s => s.toLowerCase().includes('image'))) {
      suggestions.push({
        id: 'add_images',
        label: 'Add outfit images',
        description: 'Generate AI images of suggested outfits',
        icon: 'photo.fill',
      });
    }
    suggestions.push({
      id: 'add_shopping',
      label: 'Add shopping links',
      description: 'Include links to buy similar items',
      icon: 'cart.fill',
    });
    suggestions.push({
      id: 'add_style',
      label: 'Customize style',
      description: 'Specify your preferred fashion style',
      icon: 'paintpalette.fill',
    });
  }
  
  // Spending/money suggestions
  if (nameLower.includes('spend') || nameLower.includes('roast') || templateId === 'spending-roast') {
    suggestions.push({
      id: 'add_chart',
      label: 'Add spending chart',
      description: 'Include a visual breakdown of spending',
      icon: 'chart.pie.fill',
    });
    suggestions.push({
      id: 'add_goals',
      label: 'Track savings goals',
      description: 'Compare spending against your goals',
      icon: 'target',
    });
  }
  
  // News/digest suggestions
  if (nameLower.includes('drama') || nameLower.includes('news') || nameLower.includes('digest')) {
    suggestions.push({
      id: 'add_summary',
      label: 'Add AI summary',
      description: 'Get a TL;DR of the key points',
      icon: 'text.alignleft',
    });
    suggestions.push({
      id: 'filter_topics',
      label: 'Filter by topic',
      description: 'Focus on specific topics you care about',
      icon: 'line.3.horizontal.decrease.circle',
    });
  }
  
  // Stock alert suggestions
  if (nameLower.includes('stock') || templateId === 'stock-price-alert') {
    suggestions.push({
      id: 'add_analysis',
      label: 'Add AI analysis',
      description: 'Get AI-powered market insights with alerts',
      icon: 'brain',
    });
    suggestions.push({
      id: 'add_news',
      label: 'Include related news',
      description: 'Get relevant news when price alerts trigger',
      icon: 'newspaper.fill',
    });
  }
  
  // Universal suggestions (always show some)
  suggestions.push({
    id: 'change_delivery',
    label: 'Change delivery method',
    description: 'Switch between email, push, or SMS',
    icon: 'bell.badge.fill',
  });
  
  suggestions.push({
    id: 'adjust_timing',
    label: 'Adjust timing',
    description: 'Change when this runs',
    icon: 'clock.fill',
  });
  
  suggestions.push({
    id: 'custom',
    label: 'Something else...',
    description: 'Describe what you want to change',
    icon: 'wand.and.stars',
  });
  
  return suggestions.slice(0, 6); // Return max 6 suggestions
}

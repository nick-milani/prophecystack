import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { generateStepCode, convertScheduleToCron } from '@/lib/engine';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';
import { z } from 'zod';

const createFromTemplateSchema = z.object({
  templateId: z.string(),
  values: z.record(z.string(), z.string()), // User-provided values keyed by prompt ID
  workspaceId: z.string().optional(), // Target workspace (uses default if not provided)
  suppressTestNotifications: z.boolean().optional(), // Suppress notifications during test runs (default: true)
  outputStyle: z.enum(['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary']).optional(), // Output style for mobile display
});

/**
 * POST /api/mobile/prophecies/from-template
 * 
 * Creates a prophecy from a pre-built template.
 * The workflow is pre-defined; only user values are substituted.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { templateId: rawTemplateId, values, workspaceId: requestedWorkspaceId, suppressTestNotifications, outputStyle } = createFromTemplateSchema.parse(body);

    // Normalize templateId (trim whitespace, handle case if needed)
    const templateId = rawTemplateId.trim();

    console.log('[from-template] Creating prophecy from template:', { templateId, hasValues: !!values, outputStyle });

    // Get the template from database (all templates are now AI-generated and stored in DynamicTemplate)
    // Use findUnique for exact match (same as GET endpoint)
    let dbTemplate = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });
    
    // If not found with exact match, try case-insensitive search
    if (!dbTemplate) {
      const allTemplates = await prisma.dynamicTemplate.findMany({
        select: { templateId: true, name: true, isActive: true },
      });
      const caseInsensitiveMatch = allTemplates.find(
        t => t.templateId.toLowerCase() === templateId.toLowerCase()
      );
      if (caseInsensitiveMatch) {
        // Re-fetch with the correct casing using findUnique
        dbTemplate = await prisma.dynamicTemplate.findUnique({
          where: { templateId: caseInsensitiveMatch.templateId },
        });
        console.log('[from-template] Found template with case-insensitive match:', { 
          requested: templateId, 
          found: caseInsensitiveMatch.templateId 
        });
      }
    }
    
    // Check if template is active (warn but don't block - GET endpoint doesn't check this)
    if (dbTemplate && !dbTemplate.isActive) {
      console.warn('[from-template] Template is inactive:', { templateId: dbTemplate.templateId, name: dbTemplate.name });
    }
    
    if (!dbTemplate) {
      // Log available templates for debugging
      const allTemplates = await prisma.dynamicTemplate.findMany({
        select: { templateId: true, name: true },
        take: 10,
      });
      console.error('[from-template] Template not found:', {
        requestedTemplateId: templateId,
        availableTemplates: allTemplates.map(t => t.templateId),
      });
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }
    
    console.log('[from-template] Found template:', { templateId: dbTemplate.templateId, name: dbTemplate.name });

    // Parse prompts and workflow from JSON
    const rawPrompts = dbTemplate.promptsJson as unknown as Array<{ id?: string; key?: string; required?: boolean; label: string; type: string }>;
    const workflow = dbTemplate.workflowJson as unknown as {
      triggerType: string;
      scheduleDefault?: string;
      steps: Array<{
        name: string;
        type: string;
        config: Record<string, unknown>;
      }>;
    };

    // Convert prompts: ensure 'id' field exists (convert 'key' to 'id' if needed)
    const prompts = rawPrompts.map((prompt, index) => {
      const promptId = prompt.id || prompt.key;
      if (!promptId) {
        console.error(`[from-template] Prompt at index ${index} missing both id and key:`, prompt);
        throw new Error(`Prompt at index ${index} missing id field`);
      }
      return {
        ...prompt,
        id: promptId,
      };
    });

    // Convert to template format expected by the rest of the code
    const template = {
      id: dbTemplate.templateId,
      name: dbTemplate.name,
      description: dbTemplate.description,
      icon: dbTemplate.icon,
      prompts: prompts,
      workflow: workflow,
    };

    // Validate required prompts are provided
    for (const prompt of template.prompts) {
      if (prompt.required && !values[prompt.id]) {
        return NextResponse.json(
          { error: `Missing required field: ${prompt.label}` },
          { status: 400 }
        );
      }
    }

    // Determine workspace - use requested or fall back to first membership
    let workspaceId: string;
    
    if (requestedWorkspaceId) {
      // Verify user has access to the requested workspace
      const membership = await prisma.workspaceMembership.findFirst({
        where: { userId: auth.userId, workspaceId: requestedWorkspaceId },
      });
      
      if (!membership) {
        return NextResponse.json({ error: 'Access denied to workspace' }, { status: 403 });
      }
      workspaceId = requestedWorkspaceId;
    } else {
      // Fall back to first workspace
      const membership = await prisma.workspaceMembership.findFirst({
        where: { userId: auth.userId },
      });
      
      if (!membership) {
        return NextResponse.json({ error: 'No workspace found' }, { status: 400 });
      }
      workspaceId = membership.workspaceId;
    }

    // Get default environment
    const environment = await prisma.environment.findFirst({
      where: { workspaceId },
      orderBy: { sortOrder: 'asc' },
    });

    if (!environment) {
      return NextResponse.json({ error: 'No environment found' }, { status: 400 });
    }

    // Create the prophecy with pre-built workflow
    const prophecyId = randomUUID();
    
    // Build workflow definition from template
    const workflowDefinition = {
      source: 'prebuilt_template',
      templateId: template.id,
      userValues: values,
      steps: template.workflow.steps.map((step, index) => ({
        id: `step_${index + 1}`,
        type: step.type,
        config: {
          ...step.config,
          // Substitute user values
          ...Object.fromEntries(
            Object.entries(step.config).map(([key, val]) => {
              if (typeof val === 'string' && val.endsWith('Var')) {
                const varName = val.replace('Var', '');
                return [key.replace('Var', ''), values[varName] || val];
              }
              return [key, val];
            })
          ),
        },
      })),
    };

    // Create prophecy with icon stored in settings
    const prophecy = await prisma.prophecy.create({
      data: {
        id: prophecyId,
        name: template.name,
        description: template.description,
        workspaceId,
        status: 'active', // Pre-built templates go straight to active
        createdByUserId: auth.userId,
        currentVersion: '1.0.0',
        updatedAt: new Date(),
        settings: {
          icon: template.icon || '✨',
          templateId: template.id,
          createdFrom: 'mobile', // Track that this was created on mobile
          userValues: values,
          suppressTestNotifications: suppressTestNotifications ?? true, // Default to suppress
        },
        outputStyle: outputStyle || 'text', // Set output style (default to 'text')
      },
    });

    // Create version with workflow
    const versionId = randomUUID();
    await prisma.prophecyVersion.create({
      data: {
        id: versionId,
        prophecyId,
        version: '1.0.0',
        major: 1,
        minor: 0,
        patch: 0,
        status: 'published',
        workflowDefinition: JSON.parse(JSON.stringify(workflowDefinition)),
        createdByUserId: auth.userId,
      },
    });

    // Create actual ProphecyStep records with generated code
    // First, generate all step names so we can reference them
    const stepNames: string[] = [];
    for (let i = 0; i < template.workflow.steps.length; i++) {
      const templateStep = template.workflow.steps[i];
      // Generate step to get its name (we'll regenerate with context below)
      const previewStep = generateStepCode(templateStep, values);
      stepNames.push(previewStep.stepName);
    }
    
    for (let i = 0; i < template.workflow.steps.length; i++) {
      const templateStep = template.workflow.steps[i];
      // Pass context about previous step so code can use getStepData() correctly
      const context = {
        previousStepName: i > 0 ? stepNames[i - 1] : undefined,
        allStepNames: stepNames,
      };
      const generated = generateStepCode(templateStep, values, context);
      
      await prisma.prophecyStep.create({
        data: {
          id: randomUUID(),
          prophecyId,
          prophecyVersionId: versionId,
          stepName: generated.stepName,
          description: generated.description,
          stepOrder: i,
          language: generated.language,
          code: generated.code,
          isEnabled: true,
          validationStatus: 'untested',
          updatedAt: new Date(),
        },
      });
    }

    // Create deployment
    await prisma.prophecyVersionDeployment.create({
      data: {
        prophecyId,
        prophecyVersionId: versionId,
        environmentId: environment.id,
        status: 'active',
        deployedByUserId: auth.userId,
      },
    });

    // Create schedule trigger based on template or user-provided schedule
    // Check for user-provided schedule values first, then fall back to template default
    const userScheduleRaw = values.schedule || 
      values.time || 
      values.when || 
      values.frequency || 
      values.cron || 
      values.run_schedule ||
      values.timing ||
      values.reminder_time; // Add reminder_time for birthday-style templates
    
    const templateDefault = template.workflow.triggerType === 'schedule' 
      ? template.workflow.scheduleDefault 
      : null;
    
    // Convert user input to cron expression
    let cronExpression: string | null = null;
    
    if (userScheduleRaw) {
      // Try to convert user's value to cron
      cronExpression = convertScheduleToCron(userScheduleRaw, templateDefault || undefined);
      
      // If conversion failed, log and try template default
      if (!cronExpression) {
        console.warn(`[from-template] Could not convert user schedule "${userScheduleRaw}", falling back to template default`);
        cronExpression = templateDefault ? convertScheduleToCron(templateDefault) || templateDefault : null;
      }
    } else if (templateDefault) {
      // No user input, use template default
      cronExpression = convertScheduleToCron(templateDefault) || templateDefault;
    }
    
    if (cronExpression) {
      await prisma.prophecyTrigger.create({
        data: {
          prophecyId,
          workspaceId,
          environmentId: environment.id,
          triggerType: 'schedule',
          name: `${template.name} Schedule`,
          isEnabled: true,
          cronExpression,
        },
      });
    }

    return NextResponse.json({
      id: prophecy.id,
      name: prophecy.name,
      description: prophecy.description,
      icon: template.icon || '✨',
      status: prophecy.status,
      createdAt: prophecy.createdAt,
      message: '🎉 Your prophecy is now live!',
    });
  } catch (error) {
    console.error('Error creating prophecy from template:', error);
    console.error('Error stack:', error instanceof Error ? error.stack : 'No stack');
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request format', details: error.issues },
        { status: 400 }
      );
    }
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: `Internal server error: ${errorMessage}` }, { status: 500 });
  }
}


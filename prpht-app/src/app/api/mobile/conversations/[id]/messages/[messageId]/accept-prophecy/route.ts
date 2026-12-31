import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { getTemplateById, generateStepCode, convertScheduleToCron } from '@/lib/engine';
import { scrubPersonalDetails } from '@/lib/utils/sanitize-code';
import { randomUUID } from 'crypto';
import { z } from 'zod';

interface StoredPrompt {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: string;
  options?: Array<{ value: string; label: string }>;
  toneOptions?: Array<{ value: string; label: string; emoji?: string }>;
  allowExamples?: boolean;
  examplesPlaceholder?: string;
  dataType?: string;
}

interface ProphecySettings {
  icon?: string;
  templateId?: string;
  userValues?: Record<string, string>;
  createdFrom?: string;
  prompts?: StoredPrompt[];
  source?: string;
}

type RouteParams = { params: Promise<{ id: string; messageId: string }> };

/**
 * GET /api/mobile/conversations/[id]/messages/[messageId]/accept-prophecy
 * 
 * Gets the prophecy share info for accepting. Returns template prompts
 * that need to be configured by the accepting user.
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: conversationId, messageId } = await params;

    console.log('[Accept Prophecy] Request:', { 
      conversationId, 
      messageId, 
      userId: auth.userId
    });

    // Verify user is a participant in this conversation
    const participant = await prisma.dMParticipant.findFirst({
      where: {
        conversationId,
        userId: auth.userId,
      },
    });

    if (!participant) {
      console.error('[Accept Prophecy] User not a participant:', { conversationId, userId: auth.userId });
      return NextResponse.json({ error: 'Not a participant in this conversation' }, { status: 403 });
    }

    // Get the message - try without messageType filter first to see if message exists
    let message = await prisma.dMMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
      },
    });

    if (!message) {
      console.error('[Accept Prophecy] Message not found at all:', { messageId, conversationId });
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    if (message.messageType !== 'prophecy_share') {
      console.error('[Accept Prophecy] Message is not a prophecy share:', { messageId, messageType: message.messageType });
      return NextResponse.json({ error: 'Message is not a prophecy share' }, { status: 400 });
    }

    if (!message) {
      console.error('[Accept Prophecy GET] Message not found:', { messageId, conversationId, userId: auth.userId });
      return NextResponse.json({ error: 'Prophecy share message not found' }, { status: 404 });
    }

    console.log('[Accept Prophecy GET] Found message:', messageId, 'Share data:', message.prophecyShareData);

    const shareData = message.prophecyShareData as { 
      prophecyId: string; 
      name: string; 
      description?: string; 
      icon?: string;
      templateId?: string;
    } | null;

    if (!shareData?.prophecyId) {
      console.error('[Accept Prophecy GET] Invalid share data:', message.prophecyShareData);
      return NextResponse.json({ error: 'Invalid prophecy share data' }, { status: 400 });
    }

    // Get the original prophecy - don't check workspace access since it's being shared
    // The sender has already granted permission by sharing it
    const prophecy = await prisma.prophecy.findFirst({
      where: { 
        id: shareData.prophecyId,
        deletedAt: null, // Only get non-deleted prophecies
      },
      select: {
        id: true,
        name: true,
        description: true,
        settings: true,
        steps: {
          orderBy: { stepOrder: 'asc' },
          select: {
            stepName: true,
            description: true,
            code: true,
          },
        },
      },
    });

    if (!prophecy) {
      console.error('[Accept Prophecy GET] Prophecy not found:', shareData.prophecyId, 'for user:', auth.userId);
      return NextResponse.json({ 
        error: 'Original prophecy not found. It may have been deleted or is no longer available.' 
      }, { status: 404 });
    }

    console.log('[Accept Prophecy GET] Found prophecy:', prophecy.id, 'Steps:', prophecy.steps.length);

    const settings = (prophecy.settings || {}) as ProphecySettings;
    const templateId = shareData.templateId || settings.templateId;
    
    // Get template if exists
    let template = null;
    let prompts: StoredPrompt[] = [];
    
    if (templateId) {
      template = getTemplateById(templateId);
      if (template && template.prompts) {
        prompts = template.prompts;
      }
    }

    // If AI-generated, use stored prompts
    if (!template && settings.prompts) {
      prompts = settings.prompts;
    }

    // Determine icon
    const icon = settings.icon || template?.icon || '🔮';
    const sfSymbol = template?.sfSymbol || 'wand.and.stars';

    return NextResponse.json({
      prophecyId: prophecy.id,
      name: prophecy.name,
      description: prophecy.description || template?.description || '',
      icon,
      sfSymbol,
      templateId: templateId || null,
      prompts,
      requiresConfiguration: prompts.length > 0,
      // Include original user values for reference (but user will provide their own)
      originalValues: settings.userValues || {},
    });
  } catch (error) {
    console.error('Error getting accept-prophecy info:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

const acceptSchema = z.object({
  values: z.record(z.string(), z.string()), // User-provided values
  workspaceId: z.string().optional(),
});

/**
 * POST /api/mobile/conversations/[id]/messages/[messageId]/accept-prophecy
 * 
 * Creates a copy of the shared prophecy for the accepting user,
 * using their provided values for configuration.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: conversationId, messageId } = await params;
    const body = await req.json();
    const { values, workspaceId: requestedWorkspaceId } = acceptSchema.parse(body);

    console.log('[Accept Prophecy POST] Request:', { 
      conversationId, 
      messageId, 
      userId: auth.userId,
      valuesCount: Object.keys(values).length
    });

    // Verify user is a participant in this conversation
    const participant = await prisma.dMParticipant.findFirst({
      where: {
        conversationId,
        userId: auth.userId,
      },
    });

    if (!participant) {
      console.error('[Accept Prophecy POST] User not a participant:', { conversationId, userId: auth.userId });
      return NextResponse.json({ error: 'Not a participant in this conversation' }, { status: 403 });
    }

    // Get the message - try without messageType filter first to see if message exists
    let message = await prisma.dMMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
      },
    });

    if (!message) {
      console.error('[Accept Prophecy POST] Message not found at all:', { messageId, conversationId });
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    if (message.messageType !== 'prophecy_share') {
      console.error('[Accept Prophecy POST] Message is not a prophecy share:', { messageId, messageType: message.messageType });
      return NextResponse.json({ error: 'Message is not a prophecy share' }, { status: 400 });
    }

    if (!message) {
      console.error('[Accept Prophecy POST] Message not found:', { messageId, conversationId, userId: auth.userId });
      return NextResponse.json({ error: 'Prophecy share message not found' }, { status: 404 });
    }

    console.log('[Accept Prophecy POST] Found message:', messageId, 'Share data:', message.prophecyShareData);

    const shareData = message.prophecyShareData as { 
      prophecyId: string; 
      name: string; 
      description?: string; 
      icon?: string;
      templateId?: string;
    } | null;

    if (!shareData?.prophecyId) {
      console.error('[Accept Prophecy POST] Invalid share data:', message.prophecyShareData);
      return NextResponse.json({ error: 'Invalid prophecy share data' }, { status: 400 });
    }

    // Get the original prophecy - don't check workspace access since it's being shared
    // The sender has already granted permission by sharing it
    const originalProphecy = await prisma.prophecy.findFirst({
      where: { 
        id: shareData.prophecyId,
        deletedAt: null, // Only get non-deleted prophecies
      },
      select: {
        id: true,
        name: true,
        description: true,
        settings: true,
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
        triggers: {
          where: { isEnabled: true },
          select: {
            triggerType: true,
            cronExpression: true,
            intervalMinutes: true,
          },
        },
      },
    });

    if (!originalProphecy) {
      console.error('[Accept Prophecy POST] Original prophecy not found:', shareData.prophecyId, 'for user:', auth.userId);
      return NextResponse.json({ 
        error: 'Original prophecy not found. It may have been deleted or is no longer available.' 
      }, { status: 404 });
    }

    console.log('[Accept Prophecy POST] Found prophecy:', originalProphecy.id, 'Steps:', originalProphecy.steps.length);

    const settings = (originalProphecy.settings || {}) as ProphecySettings;
    const templateId = shareData.templateId || settings.templateId;
    const template = templateId ? getTemplateById(templateId) : null;

    // Determine workspace
    let workspaceId: string;
    
    if (requestedWorkspaceId) {
      const membership = await prisma.workspaceMembership.findFirst({
        where: { userId: auth.userId, workspaceId: requestedWorkspaceId },
      });
      
      if (!membership) {
        return NextResponse.json({ error: 'Access denied to workspace' }, { status: 403 });
      }
      workspaceId = requestedWorkspaceId;
    } else {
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

    // Create the new prophecy
    const prophecyId = randomUUID();
    const versionId = randomUUID();
    
    const icon = settings.icon || template?.icon || shareData.icon || '🔮';

    // If we have a template, regenerate steps with user's values
    // Otherwise, copy steps from original prophecy
    if (template) {
      // Validate required prompts
      if (template.prompts) {
        for (const prompt of template.prompts) {
          if (prompt.required && !values[prompt.id]) {
            return NextResponse.json(
              { error: `Missing required field: ${prompt.label}` },
              { status: 400 }
            );
          }
        }
      }

      // Build workflow definition from template
      const workflowDefinition = {
        source: 'shared_prophecy',
        templateId: template.id,
        originalProphecyId: originalProphecy.id,
        userValues: values,
        steps: template.workflow.steps.map((step, index) => ({
          id: `step_${index + 1}`,
          type: step.type,
          config: step.config,
        })),
      };

      // Create prophecy
      const prophecy = await prisma.prophecy.create({
        data: {
          id: prophecyId,
          name: template.name,
          description: template.description,
          workspaceId,
          status: 'active',
          createdByUserId: auth.userId,
          currentVersion: '1.0.0',
          updatedAt: new Date(),
          settings: {
            icon,
            templateId: template.id,
            createdFrom: 'mobile',
            userValues: values,
            sharedFrom: originalProphecy.id,
          },
        },
      });

      // Create version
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

      // Generate and create steps
      const stepNames: string[] = [];
      for (let i = 0; i < template.workflow.steps.length; i++) {
        const templateStep = template.workflow.steps[i];
        const previewStep = generateStepCode(templateStep, values);
        stepNames.push(previewStep.stepName);
      }
      
      for (let i = 0; i < template.workflow.steps.length; i++) {
        const templateStep = template.workflow.steps[i];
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

      // Create schedule trigger if template has one
      const userScheduleRaw = values.schedule || values.time || values.when || values.frequency;
      const templateDefault = template.workflow.triggerType === 'schedule' 
        ? template.workflow.scheduleDefault 
        : null;
      
      let cronExpression: string | null = null;
      
      if (userScheduleRaw) {
        cronExpression = convertScheduleToCron(userScheduleRaw, templateDefault || undefined);
      } else if (templateDefault) {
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

      console.log('[Accept Prophecy] Created prophecy from template:', prophecy.id);
      
      return NextResponse.json({
        id: prophecy.id,
        name: prophecy.name,
        description: prophecy.description,
        icon,
        status: prophecy.status,
        createdAt: prophecy.createdAt,
        message: '🎉 Prophecy added to your collection!',
      });
    } else {
      // No template - copy steps directly from original
      console.log('[Accept Prophecy] No template found, copying steps directly. Steps count:', originalProphecy.steps.length);
      
      if (originalProphecy.steps.length === 0) {
        console.error('[Accept Prophecy] Original prophecy has no steps to copy');
        return NextResponse.json({ error: 'Cannot accept prophecy: original has no steps' }, { status: 400 });
      }
      const prophecy = await prisma.prophecy.create({
        data: {
          id: prophecyId,
          name: originalProphecy.name,
          description: originalProphecy.description,
          workspaceId,
          status: 'active',
          createdByUserId: auth.userId,
          currentVersion: '1.0.0',
          updatedAt: new Date(),
          settings: {
            icon: settings.icon,
            createdFrom: 'mobile',
            sharedFrom: originalProphecy.id,
            // Don't copy userValues for non-template prophecies (they're scrubbed)
          } as any,
        },
      });

      // Create version
      await prisma.prophecyVersion.create({
        data: {
          id: versionId,
          prophecyId,
          version: '1.0.0',
          major: 1,
          minor: 0,
          patch: 0,
          status: 'published',
          workflowDefinition: {
            source: 'shared_prophecy',
            originalProphecyId: originalProphecy.id,
            userValues: values,
          },
          createdByUserId: auth.userId,
        },
      });

      // Copy steps from original, scrubbing personal details
      for (const step of originalProphecy.steps) {
        // Scrub personal details from code (emails, API keys, tokens, etc.)
        let code = scrubPersonalDetails(step.code);

        await prisma.prophecyStep.create({
          data: {
            id: randomUUID(),
            prophecyId,
            prophecyVersionId: versionId,
            stepName: step.stepName,
            description: step.description,
            stepOrder: step.stepOrder,
            language: step.language,
            code,
            isEnabled: step.isEnabled,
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

      // Copy trigger if exists
      const originalTrigger = originalProphecy.triggers[0];
      if (originalTrigger?.triggerType === 'schedule' && originalTrigger.cronExpression) {
        await prisma.prophecyTrigger.create({
          data: {
            prophecyId,
            workspaceId,
            environmentId: environment.id,
            triggerType: 'schedule',
            name: `${originalProphecy.name} Schedule`,
            isEnabled: true,
            cronExpression: originalTrigger.cronExpression,
          },
        });
      }

      return NextResponse.json({
        id: prophecy.id,
        name: prophecy.name,
        description: prophecy.description,
        icon,
        status: prophecy.status,
        createdAt: prophecy.createdAt,
        message: '🎉 Prophecy added to your collection!',
      });
    }
  } catch (error) {
    console.error('Error accepting shared prophecy:', error);
    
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

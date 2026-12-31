/**
 * POST /api/prophecies/:id/convert-to-template
 * 
 * Converts a prophecy into a reusable template.
 * Extracts workflow, steps, and creates a template that others can use.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;

    // Get the prophecy with all its data
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { userId: session.user.id },
            },
          },
        },
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
        triggers: {
          where: { isEnabled: true },
          take: 1,
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Check if template already exists for this prophecy
    const existingTemplate = await prisma.dynamicTemplate.findFirst({
      where: {
        createdByUserId: session.user.id,
        // Check if template name matches prophecy name (likely same template)
        name: prophecy.name,
      },
    });

    if (existingTemplate) {
      return NextResponse.json({
        success: true,
        message: 'Template already exists for this prophecy',
        template: {
          id: existingTemplate.id,
          templateId: existingTemplate.templateId,
          name: existingTemplate.name,
        },
        alreadyExists: true,
      });
    }

    // Determine trigger type
    const trigger = prophecy.triggers[0];
    const triggerType = trigger?.triggerType === 'schedule' ? 'schedule' : 'event';
    // Extract schedule default from trigger (cronExpression takes precedence, otherwise construct from intervalMinutes)
    let scheduleDefault: string | undefined = undefined;
    if (trigger?.triggerType === 'schedule') {
      if (trigger.cronExpression) {
        scheduleDefault = trigger.cronExpression;
      } else if (trigger.intervalMinutes) {
        // Convert interval minutes to cron expression (e.g., "*/15 * * * *" for every 15 minutes)
        scheduleDefault = `*/${trigger.intervalMinutes} * * * *`;
      }
    }

    // Convert steps to workflow format
    const workflowSteps = prophecy.steps
      .filter(step => step.isEnabled) // Only include enabled steps
      .map((step, index) => {
        // Determine step type from code/description
        let stepType = 'fetch'; // Default
        const code = step.code.toLowerCase();
        const stepName = step.stepName.toLowerCase();
        
        if (code.includes('notify') || code.includes('notification') || stepName.includes('notify')) {
          stepType = 'notify';
        } else if (code.includes('send_email') || code.includes('email') || stepName.includes('email')) {
          stepType = 'send_email';
        } else if (code.includes('send_sms') || code.includes('sms') || stepName.includes('sms') || stepName.includes('text')) {
          stepType = 'send_sms';
        } else if (code.includes('ai') || code.includes('analyze') || stepName.includes('ai') || stepName.includes('analyze')) {
          stepType = 'ai_analysis';
        } else if (code.includes('weather') || stepName.includes('weather')) {
          stepType = 'get_weather';
        } else if (code.includes('stock') || stepName.includes('stock')) {
          stepType = 'get_stock_price';
        } else if (code.includes('aggregate') || stepName.includes('aggregate')) {
          stepType = 'aggregate_data';
        } else if (code.includes('compare') || stepName.includes('compare')) {
          stepType = 'compare_sources';
        } else if (code.includes('monitor') || stepName.includes('monitor')) {
          stepType = 'monitor_social';
        } else if (code.includes('schedule') || stepName.includes('schedule')) {
          stepType = 'schedule';
        }

        return {
          type: stepType,
          config: {
            code: step.code,
            language: step.language,
            stepName: step.stepName,
            description: step.description,
            ...(step.parallelGroupId && { parallelGroupId: step.parallelGroupId }),
          },
        };
      });

    // Create basic prompts (can be customized later)
    // Extract prompts from original template if prophecy was created from one
    let prompts: any[] = [];
    const settings = prophecy.settings as Record<string, unknown> | null;
    const originalTemplateId = settings?.templateId as string | undefined;
    
    if (originalTemplateId) {
      // Try to get prompts from original template
      const originalTemplate = await prisma.dynamicTemplate.findUnique({
        where: { templateId: originalTemplateId },
      });
      
      if (originalTemplate?.promptsJson) {
        prompts = originalTemplate.promptsJson as any[];
      }
    }

    // If no prompts from original template, create basic ones
    if (prompts.length === 0) {
      prompts = [
        {
          id: 'delivery_channels',
          type: 'delivery_channels',
          label: 'How to receive notifications?',
          required: true,
          defaultValue: 'push',
        },
      ];
    }

    // Generate template ID
    const templateId = `user-${session.user.id}-${Date.now()}-${randomUUID().substring(0, 8)}`;

    // Determine category (default to 'daily')
    const category = 'daily'; // Could be enhanced to detect from prophecy name/description

    // Create the template
    const template = await prisma.dynamicTemplate.create({
      data: {
        templateId,
        name: prophecy.name,
        description: prophecy.description || `Template created from "${prophecy.name}" prophecy`,
        category,
        icon: '🔮', // Default icon
        sfSymbol: 'sparkles',
        viralAngle: `POV: You automated "${prophecy.name}"`,
        promptsJson: prompts,
        workflowJson: {
          triggerType,
          scheduleDefault,
          steps: workflowSteps,
        },
        isActive: true,
        isBuiltIn: false,
        generatedByAi: false,
        createdByUserId: session.user.id,
        isWorldwide: true,
        activatedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Prophecy converted to template successfully',
      template: {
        id: template.id,
        templateId: template.templateId,
        name: template.name,
        description: template.description,
        category: template.category,
      },
    });
  } catch (error) {
    console.error('Error converting prophecy to template:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

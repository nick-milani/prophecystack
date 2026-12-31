import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { getTemplateById, generateStepCode } from '@/lib/engine';

/**
 * DELETE /api/mobile/prophecies/[id]
 * 
 * Soft deletes a prophecy (moves to trash for 30 days).
 * To restore, use PATCH with action: 'restore'.
 */
export async function DELETE(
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
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check user has access to this workspace
    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Check if already deleted
    if (prophecy.deletedAt) {
      return NextResponse.json({ 
        success: true, 
        message: 'Prophecy is already in trash',
        deletedAt: prophecy.deletedAt,
      });
    }

    // Soft delete - set deletedAt timestamp
    const updated = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: { 
        deletedAt: new Date(),
        status: 'deleted',
      },
    });

    // Disable all triggers to stop scheduled runs
    await prisma.prophecyTrigger.updateMany({
      where: { prophecyId },
      data: { isEnabled: false },
    });

    return NextResponse.json({ 
      success: true, 
      message: 'Prophecy moved to trash. It will be permanently deleted after 30 days.',
      deletedAt: updated.deletedAt,
      canRestore: true,
    });
  } catch (error) {
    console.error('Error deleting prophecy:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Schema for field mapping - supports both legacy format and new segments format
const segmentMappingSchema = z.object({
  type: z.enum(['field', 'text']),
  field: z.object({
    source: z.enum(['step', 'variable', 'static']),
    stepId: z.string().optional(),
    stepName: z.string().optional(),
    fieldPath: z.string(),
    fallback: z.string().optional(),
    transform: z.enum(['none', 'format_currency', 'format_date', 'truncate']).optional(),
  }).optional(),
  text: z.string().optional(),
});

const fieldMappingSchema = z.object({
  // New: Concatenated segments (fields + text)
  segments: z.array(segmentMappingSchema).optional(),
  // Legacy: Single field (for backward compatibility)
  source: z.enum(['step', 'variable', 'static']).optional(),
  stepId: z.string().optional(),
  stepName: z.string().optional(),
  fieldPath: z.string().optional(),
  fallback: z.string().optional(),
  transform: z.enum(['none', 'format_currency', 'format_date', 'truncate']).optional(),
}).refine(
  (data) => {
    // Must have either segments (non-empty) OR legacy fields (source + fieldPath)
    // Empty segments array is not valid - but allow completely empty objects (all undefined)
    const hasSegments = data.segments && Array.isArray(data.segments) && data.segments.length > 0;
    const hasLegacy = data.source && data.fieldPath;
    const isCompletelyEmpty = !data.segments && !data.source && !data.fieldPath && 
                              !data.stepId && !data.stepName && !data.fallback && !data.transform;
    // Allow if has segments, has legacy fields, or is completely empty (optional field)
    return hasSegments || hasLegacy || isCompletelyEmpty;
  },
  { message: "Field mapping must have either non-empty segments array or source+fieldPath" }
);

const itemSlotMappingSchema = z.object({
  icon: fieldMappingSchema.optional(),
  emoji: fieldMappingSchema.optional(),
  label: fieldMappingSchema,
  sublabel: fieldMappingSchema.optional(),
  image: fieldMappingSchema.optional(),
});

const statSlotMappingSchema = z.object({
  value: fieldMappingSchema,
  label: fieldMappingSchema,
  emoji: fieldMappingSchema.optional(),
  trend: fieldMappingSchema.optional(),
});

const outputMappingSchema = z.object({
  version: z.number(),
  style: z.enum(['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary']),
  slots: z.object({
    headline: fieldMappingSchema.optional(),
    preview: fieldMappingSchema.optional(),
    fullContent: fieldMappingSchema.optional(),
    items: z.array(itemSlotMappingSchema).optional(),
    stats: z.array(statSlotMappingSchema).optional(),
    images: fieldMappingSchema.optional(),
  }),
  availableFields: z.array(z.object({
    id: z.string(),
    source: z.enum(['step', 'variable', 'static']),
    stepId: z.string().optional(),
    stepName: z.string().optional(),
    fieldPath: z.string(),
    fieldType: z.enum(['string', 'number', 'array', 'object', 'boolean']),
    sampleValue: z.unknown().optional(),
    label: z.string(),
    description: z.string().optional(),
  })).optional(),
});

const updateProphecySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  values: z.record(z.string(), z.string()).optional(),
  schedule: z.string().optional(),
  status: z.enum(['active', 'paused', 'draft']).optional(),
  visibility: z.enum(['private', 'unlisted', 'public']).optional(),
  outputStyle: z.enum(['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary']).optional(),
  outputMapping: outputMappingSchema.optional(),
  suppressTestNotifications: z.boolean().optional(),
});

interface ProphecySettings {
  templateId?: string;
  userValues?: Record<string, string>;
  icon?: string;
  createdFrom?: string;
  source?: string;
  customized?: boolean; // True if prophecy has been customized from original template
  suppressTestNotifications?: boolean; // Suppress notifications during test runs
}

/**
 * PATCH /api/mobile/prophecies/[id]
 * 
 * Updates a prophecy created on mobile.
 * Updates both the prophecy record and the stored user values.
 */
export async function PATCH(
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
    
    // Log the incoming request for debugging
    console.log('[PATCH /mobile/prophecies/:id] Request:', {
      prophecyId,
      body: JSON.stringify(body),
      visibility: body.visibility,
    });
    
    const data = updateProphecySchema.parse(body);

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
        triggers: true,
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check user has access
    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const currentSettings = prophecy.settings as ProphecySettings | null;

    // Allow outputStyle, visibility, and status updates for all prophecies
    // Only block values/settings changes for desktop-created prophecies (which require code regeneration)
    const isDesktopCreated = currentSettings?.createdFrom !== 'mobile';
    const isChangingValues = data.values !== undefined;
    const isChangingSettings = data.suppressTestNotifications !== undefined;
    
    if (isDesktopCreated && (isChangingValues || isChangingSettings)) {
      return NextResponse.json(
        { error: 'This prophecy was created on desktop. Edit it at prophecystack.ai.' },
        { status: 400 }
      );
    }

    // Build updated settings
    const updatedSettings: ProphecySettings = {
      ...currentSettings,
    };

    const valuesChanged = data.values !== undefined;
    if (data.values) {
      updatedSettings.userValues = data.values;
    }
    
    // Update suppressTestNotifications if provided
    if (data.suppressTestNotifications !== undefined) {
      updatedSettings.suppressTestNotifications = data.suppressTestNotifications;
    }

    // Update the prophecy
    const updateData: any = {
      settings: updatedSettings as unknown as Prisma.InputJsonValue,
      updatedAt: new Date(),
    };

    // Only include fields that are explicitly provided
    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.visibility !== undefined) {
      console.log('[PATCH /mobile/prophecies/:id] Updating visibility:', data.visibility);
      updateData.visibility = data.visibility;
    }
    if (data.outputStyle !== undefined) updateData.outputStyle = data.outputStyle;
    if (data.outputMapping !== undefined) {
      console.log('[PATCH /mobile/prophecies/:id] Saving outputMapping:', JSON.stringify(data.outputMapping, null, 2));
      updateData.outputMappingJson = data.outputMapping as unknown as Prisma.InputJsonValue;
    }

    console.log('[PATCH /mobile/prophecies/:id] Update data:', JSON.stringify(updateData, null, 2));

    const updated = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: updateData,
    });
    
    console.log('[PATCH /mobile/prophecies/:id] Updated prophecy visibility:', updated.visibility);
    if (data.outputMapping !== undefined) {
      console.log('[PATCH /mobile/prophecies/:id] Saved outputMapping to DB:', JSON.stringify(updated.outputMappingJson, null, 2));
    }

    // If this is a template-based prophecy and values changed, regenerate step code
    // Only regenerate if the prophecy hasn't been customized (steps match template structure)
    if (valuesChanged && currentSettings?.templateId && data.values && !currentSettings?.customized) {
      const template = getTemplateById(currentSettings.templateId);
      if (template) {
        // Get all enabled steps for this prophecy
        const steps = await prisma.prophecyStep.findMany({
          where: {
            prophecyId,
            isEnabled: true,
          },
          orderBy: { stepOrder: 'asc' },
        });

        // Only regenerate if step count matches template (safety check)
        if (steps.length === template.workflow.steps.length) {
          // Generate step names first (needed for context)
          const stepNames: string[] = [];
          for (let i = 0; i < template.workflow.steps.length; i++) {
            const templateStep = template.workflow.steps[i];
            const previewStep = generateStepCode(templateStep, data.values);
            stepNames.push(previewStep.stepName);
          }

          // Regenerate and update each step
          for (let i = 0; i < template.workflow.steps.length; i++) {
            const templateStep = template.workflow.steps[i];
            const existingStep = steps[i];
            
            // Generate new code with updated values
            const context = {
              previousStepName: i > 0 ? stepNames[i - 1] : undefined,
              allStepNames: stepNames,
            };
            const generated = generateStepCode(templateStep, data.values, context);

            // Update the step code
            await prisma.prophecyStep.update({
              where: { id: existingStep.id },
              data: {
                code: generated.code,
                description: generated.description,
                stepName: generated.stepName,
                validationStatus: 'untested', // Mark as untested since code changed
                updatedAt: new Date(),
              },
            });
          }
        }
      }
    }

    // Update schedule trigger if schedule changed
    if (data.schedule !== undefined) {
      // Find existing schedule trigger
      const existingTrigger = prophecy.triggers.find(t => t.triggerType === 'schedule');
      
      if (data.schedule && existingTrigger) {
        // Update existing trigger
        await prisma.prophecyTrigger.update({
          where: { id: existingTrigger.id },
          data: { cronExpression: data.schedule },
        });
      } else if (data.schedule && !existingTrigger) {
        // Create new trigger
        const environment = await prisma.environment.findFirst({
          where: { workspaceId: prophecy.workspaceId },
          orderBy: { sortOrder: 'asc' },
        });
        
        if (environment) {
          await prisma.prophecyTrigger.create({
            data: {
              prophecyId,
              workspaceId: prophecy.workspaceId,
              environmentId: environment.id,
              triggerType: 'schedule',
              name: `${updated.name} Schedule`,
              isEnabled: true,
              cronExpression: data.schedule,
            },
          });
        }
      } else if (!data.schedule && existingTrigger) {
        // Remove schedule trigger
        await prisma.prophecyTrigger.delete({
          where: { id: existingTrigger.id },
        });
      }
    }

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      description: updated.description,
      icon: updatedSettings.icon || '✨',
      status: updated.status,
      visibility: updated.visibility,
      outputStyle: updated.outputStyle || 'text',
      createdAt: updated.createdAt,
      message: 'Prophecy updated successfully!',
    });
  } catch (error) {
    console.error('[PATCH /mobile/prophecies/:id] Error updating prophecy:', error);
    
    if (error instanceof z.ZodError) {
      const zodError = error as z.ZodError;
      console.error('[PATCH /mobile/prophecies/:id] Zod validation error:', JSON.stringify(zodError.issues, null, 2));
      return NextResponse.json(
        { 
          error: 'Invalid request format',
          details: zodError.issues.map((e: z.ZodIssue) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ 
      error: 'Internal server error',
      message: error instanceof Error ? error.message : String(error),
    }, { status: 500 });
  }
}


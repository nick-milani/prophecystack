import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { getTemplateById } from '@/lib/engine';

interface ProphecySettings {
  templateId?: string;
  userValues?: Record<string, string>;
  icon?: string;
  createdFrom?: string;
  source?: string;
  customized?: boolean;
  customizations?: string[];
  suppressTestNotifications?: boolean;
}

/**
 * GET /api/mobile/prophecies/[id]/edit-details
 * 
 * Returns the template and user values used to create a prophecy,
 * allowing the mobile app to re-display the creation flow for editing.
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

    // Get the prophecy with its settings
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
        triggers: {
          where: { isEnabled: true },
          take: 1,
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

    const settings = prophecy.settings as ProphecySettings | null;
    const templateId = settings?.templateId;
    const userValues = settings?.userValues || {};
    const createdFrom = settings?.createdFrom;

    // If not created from mobile, can't edit on mobile
    // But still return templateId so users can rate the template
    if (createdFrom !== 'mobile') {
      return NextResponse.json({
        editable: false,
        reason: 'This prophecy was created on desktop and has advanced logic. Edit it at prophecystack.ai.',
        prophecyId: prophecy.id,
        name: prophecy.name,
        description: prophecy.description,
        icon: settings?.icon || '✨',
        status: prophecy.status,
        templateId, // Include templateId so rating still works
        template: null,
        prompts: null,
        userValues: null,
        schedule: null,
        createdFrom,
        customized: settings?.customized || false,
        suppressTestNotifications: settings?.suppressTestNotifications ?? true,
      });
    }

    // Get template details if created from template
    let template = null;
    let prompts: Array<{
      id: string;
      type: string;
      label: string;
      placeholder: string | null;
      required: boolean;
      defaultValue: string | null;
      options: Array<{ value: string; label: string }> | null;
      toneOptions: Array<{ value: string; label: string; emoji: string }> | null;
      allowExamples: boolean | null;
      examplesPlaceholder: string | null;
      dataType: string | null;
      dataSourceOptions: Array<{ value: string; label: string; description: string; requiresIntegration: string | null }> | null;
      showIf: { promptId: string; contains: string } | null;
    }> = [];

    if (templateId) {
      const templateData = getTemplateById(templateId);
      if (templateData) {
        template = {
          id: templateData.id,
          name: templateData.name,
          description: templateData.description,
          category: templateData.category,
          icon: templateData.icon,
          sfSymbol: templateData.sfSymbol || 'sparkles',
        };
        prompts = templateData.prompts.map((p) => ({
          id: p.id,
          type: p.type,
          label: p.label,
          placeholder: p.placeholder || null,
          required: p.required,
          defaultValue: p.defaultValue || null,
          options: p.options?.map((o) => ({ value: o.value, label: o.label })) || null,
          toneOptions: p.toneOptions?.map((t) => ({ 
            value: t.value, 
            label: t.label, 
            emoji: t.emoji 
          })) || null,
          allowExamples: p.allowExamples || null,
          examplesPlaceholder: p.examplesPlaceholder || null,
          dataType: p.dataType || null,
          dataSourceOptions: null, // Fetched dynamically via /api/mobile/templates/[id]
          showIf: p.showIf ? { promptId: p.showIf.promptId, contains: p.showIf.contains } : null,
        }));
      }
    }

    // Get schedule from trigger
    const schedule = prophecy.triggers[0]?.cronExpression || null;

    return NextResponse.json({
      editable: true,
      prophecyId: prophecy.id,
      name: prophecy.name,
      description: prophecy.description,
      icon: settings?.icon || '✨',
      status: prophecy.status,
      templateId,
      template,
      prompts,
      userValues,
      schedule,
      createdFrom,
      customized: settings?.customized || false, // Indicate if prophecy has been customized
      suppressTestNotifications: settings?.suppressTestNotifications ?? true, // Default to suppress
    });
  } catch (error) {
    console.error('Error fetching prophecy edit details:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}


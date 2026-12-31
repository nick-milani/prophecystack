import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';
import { cronToHumanReadable } from '@/lib/cron-utils';
import { extractAllFields } from '@/lib/output-schema/field-discovery';
import { autoAssignMapping, cleanDisplayMapping, type DisplayMapping } from '@/lib/output-schema/auto-assign';
import { applyDisplayMapping } from '@/lib/output-schema/apply-display-mapping';

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:read') || await checkPermission(auth, 'api:prophecies') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const searchParams = req.nextUrl.searchParams;
    const workspaceId = searchParams.get('workspaceId');
    const showDeleted = searchParams.get('deleted') === 'true';

    // Get accessible workspaces efficiently
    let workspaceIds: string[];
    
    if (auth.apiKey && auth.workspaceId) {
      // API key is scoped to one workspace
      workspaceIds = [auth.workspaceId];
    } else if (auth.userId) {
      // Session - get user's workspaces (via both workspace memberships AND org memberships)
      // Do both queries in parallel for better performance
      const [directWorkspaces, orgMemberships] = await Promise.all([
        prisma.workspaceMembership.findMany({
          where: { userId: auth.userId },
          select: { workspaceId: true },
        }),
        prisma.orgMembership.findMany({
          where: { userId: auth.userId },
          select: {
            organizationId: true,
          },
        }),
      ]);
      
      const directWorkspaceIds = directWorkspaces.map(wm => wm.workspaceId);
      
      // Get org workspace IDs in a separate optimized query
      let orgWorkspaceIds: string[] = [];
      if (orgMemberships.length > 0) {
        const orgIds = orgMemberships.map(om => om.organizationId);
        const orgWorkspaces = await prisma.workspace.findMany({
          where: {
            organizationId: { in: orgIds },
          },
          select: { id: true },
        });
        orgWorkspaceIds = orgWorkspaces.map(w => w.id);
      }
      
      // Combine both sources of workspace access
      workspaceIds = [...new Set([...directWorkspaceIds, ...orgWorkspaceIds])];
    } else {
      workspaceIds = [];
    }

    // Filter by workspace if provided
    const where: any = {
      workspaceId: { in: workspaceIds },
      // Filter by deleted status
      deletedAt: showDeleted ? { not: null } : null,
    };

    if (workspaceId && workspaceIds.includes(workspaceId)) {
      where.workspaceId = workspaceId;
    }

    // Get all prophecies first (we'll filter and limit after)
    const allProphecies = await prisma.prophecy.findMany({
      where,
      include: {
        workspace: true,
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
          include: {
            steps: {
              orderBy: { stepOrder: 'asc' },
              select: {
                outputData: true,
              },
            },
          },
        },
        deployments: {
          where: { status: 'active' },
          select: { environmentId: true },
          distinct: ['environmentId'],
        },
        triggers: {
          where: { isEnabled: true },
          select: {
            triggerType: true,
            cronExpression: true,
            intervalMinutes: true,
          },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    // If not showing deleted, apply limit of 30 (excluding prophecies from pinned templates)
    let prophecies = allProphecies;
    if (!showDeleted && auth.userId) {
      // Get user's pinned templates
      const pinnedTemplates = await prisma.userPinnedTemplate.findMany({
        where: { userId: auth.userId },
        select: { templateId: true },
      });
      const pinnedTemplateIds = new Set(pinnedTemplates.map(pt => pt.templateId));
      
      // Separate pinned and non-pinned prophecies
      const pinnedProphecies: typeof allProphecies = [];
      const nonPinnedProphecies: typeof allProphecies = [];
      
      for (const prophecy of allProphecies) {
        const settings = prophecy.settings as Record<string, any> | null;
        const prophecyTemplateId = settings?.templateId as string | undefined;
        if (prophecyTemplateId && pinnedTemplateIds.has(prophecyTemplateId)) {
          pinnedProphecies.push(prophecy);
        } else {
          nonPinnedProphecies.push(prophecy);
        }
      }
      
      // Limit non-pinned to 30, then combine with all pinned
      const limitedNonPinned = nonPinnedProphecies.slice(0, 30);
      prophecies = [...pinnedProphecies, ...limitedNonPinned];
    }

    // Get template info for prophecies created from templates
    const templateIds = prophecies
      .map(p => {
        const settings = p.settings as Record<string, any> | null;
        return settings?.templateId as string | undefined;
      })
      .filter((id): id is string => !!id);
    
    const templates = templateIds.length > 0
      ? await prisma.dynamicTemplate.findMany({
          where: { templateId: { in: templateIds } },
          select: {
            templateId: true,
            isBuiltIn: true,
            generatedByAi: true,
            createdByUserId: true,
            createdBy: {
              select: {
                id: true,
                displayName: true,
                username: true,
                profilePictureUrl: true,
              },
            },
          },
        })
      : [];
    
    const templateMap = new Map(templates.map(t => [t.templateId, t]));

    // Transform to match frontend type
    const formatted = prophecies.map((p) => {
      // Extract settings
      const settings = p.settings as Record<string, any> | null;
      const icon = settings?.icon || getDefaultIcon(p.name);
      const createdFrom = settings?.createdFrom || 'desktop'; // mobile or desktop
      const templateId = settings?.templateId as string | undefined;
      
      // Get template info if this prophecy was created from a template
      let templateCreator = null;
      let isFromSystemTemplate = false;
      
      if (templateId) {
        const template = templateMap.get(templateId);
        if (template) {
          // Check if it's a system template (built-in or AI-generated by system)
          isFromSystemTemplate = template.isBuiltIn || (template.generatedByAi && !template.createdByUserId);
          
          if (!isFromSystemTemplate && template.createdBy) {
            // User-created template
            templateCreator = {
              id: template.createdBy.id,
              name: template.createdBy.displayName || template.createdBy.username || 'Unknown',
              username: template.createdBy.username,
              image: template.createdBy.profilePictureUrl,
            };
          }
        }
      }
      
        // Extract latest run data for mobile home screen (simplified)
        const latestRun = p.runs[0];
        let latestRunData = null;
        
        if (latestRun) {
            const outputs = latestRun.outputs as Record<string, any> | null;
            
            
            if (latestRun.status === 'failed') {
                latestRunData = {
                    id: latestRun.id,
                    status: latestRun.status,
                    startedAt: latestRun.startedAt,
                    completedAt: latestRun.completedAt,
                    headline: 'Run failed',
                    preview: latestRun.errorMessage || 'Execution failed',
                    fullContent: null,
                    resultType: 'error',
                    items: null,
                    stats: null,
                    images: null,
                    deliveredTo: null,
                };
            } else if (outputs && typeof outputs === 'object' && Object.keys(outputs).length > 0) {
                // Use simplified display mapping
                const rawSavedMapping = p.outputMappingJson as any;
                // Clean up any legacy template syntax from saved mapping
                const savedMapping = rawSavedMapping ? cleanDisplayMapping(rawSavedMapping) : null;
                const fields = extractAllFields(outputs);
                const display = savedMapping || autoAssignMapping(fields);
                const rendered = applyDisplayMapping(display, outputs);
                
                // Ensure we have at least some content to display
                const hasContent = rendered.headline || rendered.preview || rendered.fullContent || 
                                 (rendered.items && rendered.items.length > 0) || 
                                 (rendered.stats && rendered.stats.length > 0) || 
                                 (rendered.images && rendered.images.length > 0);
                
                // If no content was rendered, provide fallback
                if (!hasContent) {
                    // Try to show raw output as JSON string as fallback
                    const outputString = JSON.stringify(outputs, null, 2);
                    latestRunData = {
                        id: latestRun.id,
                        status: latestRun.status,
                        startedAt: latestRun.startedAt,
                        completedAt: latestRun.completedAt,
                        headline: 'Run completed',
                        preview: outputString.length > 200 ? outputString.substring(0, 200) + '...' : outputString,
                        fullContent: outputString,
                        resultType: 'text',
                        items: null,
                        stats: null,
                        images: null,
                        deliveredTo: null,
                    };
                } else {
                    latestRunData = {
                        id: latestRun.id,
                        status: latestRun.status,
                        startedAt: latestRun.startedAt,
                        completedAt: latestRun.completedAt,
                        headline: rendered.headline,
                        preview: rendered.preview,
                        fullContent: rendered.fullContent,
                        resultType: display.itemsSource ? 'items' : display.statsSource ? 'stats' : display.imagesSource ? 'images' : 'text',
                        items: rendered.items?.map(item => ({
                            icon: item.icon || 'circle',
                            emoji: typeof item.emoji === 'string' ? item.emoji : undefined,
                            label: typeof item.label === 'string' ? item.label : String(item.label || ''),
                            sublabel: typeof item.sublabel === 'string' ? item.sublabel : undefined,
                            image: typeof item.image === 'string' ? item.image : undefined,
                            url: typeof item.url === 'string' ? item.url : undefined,
                        })).filter(item => {
                            // Filter out items with [object Object] labels
                            return item.label && item.label !== '[object Object]' && item.label !== '[object Array]';
                        }) || null,
                        stats: rendered.stats?.map(stat => ({
                            value: stat.value,
                            label: stat.label,
                            emoji: stat.emoji,
                            trend: stat.trend,
                        })) || null,
                        images: rendered.images,
                        deliveredTo: null,
                    };
                }
            } else if (latestRun.status === 'success' || latestRun.status === 'completed') {
                // Run succeeded but has no output data
                latestRunData = {
                    id: latestRun.id,
                    status: latestRun.status,
                    startedAt: latestRun.startedAt,
                    completedAt: latestRun.completedAt,
                    headline: 'Run completed',
                    preview: 'No output data available',
                    fullContent: null,
                    resultType: 'text',
                    items: null,
                    stats: null,
                    images: null,
                    deliveredTo: null,
                };
            }
          }
      
      // Parse schedule from triggers
      const scheduleTrigger = p.triggers.find(t => t.triggerType === 'schedule');
      const schedule = scheduleTrigger 
        ? cronToHumanReadable(scheduleTrigger.cronExpression, scheduleTrigger.intervalMinutes)
        : null;
      
      return {
        id: p.id,
        name: p.name,
        description: p.description || '',
        icon, // Emoji icon for the prophecy
        createdFrom, // 'mobile' or 'desktop'
        workspace: p.workspace.name,
        workspaceId: p.workspaceId,
        status: p.status,
        visibility: p.visibility || 'private', // Include visibility for mobile app
        tags: [], // TODO: derive from integrations/steps
        lastRun: latestRun?.startedAt || null,
        latestRun: latestRunData, // Full run data for mobile home screen
        schedule, // Human-readable schedule (e.g., "Daily at 8AM", "Hourly")
        successRate: 0, // TODO: calculate from runs
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        deletedAt: p.deletedAt,
        outputStyle: p.outputStyle || 'text', // Mobile output style
        // Extract imagePosition from outputMappingJson if available
        imagePosition: (p.outputMappingJson as any)?.imagePosition || 'top',
        // Count of environments with active deployments
        deployedEnvironments: p.deployments.length,
        // Template info
        templateId: templateId || null,
        templateCreator: templateCreator,
        isFromSystemTemplate: isFromSystemTemplate,
      };
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error('Error fetching prophecies:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:write') || await checkPermission(auth, 'api:prophecies') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const body = await req.json();
    const { name, description, workspaceId } = body;

    if (!name) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      );
    }

    // Verify user has access to workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        userId: auth.userId,
        workspaceId: workspaceId || undefined,
      },
    });

    if (!membership && workspaceId) {
      return NextResponse.json(
        { error: 'Workspace access denied' },
        { status: 403 }
      );
    }

    // Use first workspace if none specified
    let targetWorkspaceId = workspaceId;
    if (!targetWorkspaceId) {
      const firstWorkspace = await prisma.workspaceMembership.findFirst({
        where: { userId: auth.userId },
      });
      if (!firstWorkspace) {
        return NextResponse.json(
          { error: 'No workspace found' },
          { status: 400 }
        );
      }
      targetWorkspaceId = firstWorkspace.workspaceId;
    }

    const prophecy = await prisma.prophecy.create({
      data: {
        id: randomUUID(),
        name,
        description: description || '',
        workspaceId: targetWorkspaceId,
        status: 'draft',
        createdByUserId: auth.userId,
        currentVersion: '0.1.0',
        updatedAt: new Date(),
      },
      include: {
        workspace: true,
      },
    });

    // Create initial version
    await prisma.prophecyVersion.create({
      data: {
        id: randomUUID(),
        prophecyId: prophecy.id,
        version: '0.1.0',
        major: 0,
        minor: 1,
        patch: 0,
        status: 'draft',
        workflowDefinition: { steps: [] },
        createdByUserId: auth.userId,
      },
    });

    // Create default API triggers for all environments in the workspace
    const environments = await prisma.environment.findMany({
      where: { workspaceId: targetWorkspaceId },
      orderBy: { sortOrder: 'asc' },
    });

    if (environments.length > 0) {
      await prisma.prophecyTrigger.createMany({
        data: environments.map((env) => ({
          prophecyId: prophecy.id,
          workspaceId: targetWorkspaceId,
          environmentId: env.id,
          triggerType: 'api',
          name: `API Trigger (${env.name})`,
          isEnabled: !env.isProduction, // Disabled by default for production
          apiPath: `${prophecy.id}-${env.slug}`,
          apiKeyRequired: env.isProduction, // Require API key for production
          responseMode: 'sync',
        })),
        skipDuplicates: true,
      });
    }

    return NextResponse.json({
      id: prophecy.id,
      name: prophecy.name,
      description: prophecy.description || '',
      icon: getDefaultIcon(prophecy.name),
      workspace: prophecy.workspace.name,
      workspaceId: prophecy.workspaceId,
      status: prophecy.status,
      tags: [],
      lastRun: null,
      successRate: 0,
      createdAt: prophecy.createdAt,
      updatedAt: prophecy.updatedAt,
    });
  } catch (error) {
    console.error('Error creating prophecy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper to get default icon based on prophecy name
function getDefaultIcon(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('wear') || n.includes('weather') || n.includes('jacket')) return '👕';
  if (n.includes('twitter') || n.includes('drama')) return '🐦';
  if (n.includes('spending') || n.includes('roast')) return '🔥';
  if (n.includes('mom') || n.includes('text')) return '💕';
  if (n.includes('birthday')) return '🎂';
  if (n.includes('news') || n.includes('digest')) return '📰';
  if (n.includes('revenue') || n.includes('stripe')) return '💰';
  if (n.includes('morning') || n.includes('brief')) return '☀️';
  if (n.includes('email')) return '📧';
  if (n.includes('slack')) return '💬';
  if (n.includes('calendar') || n.includes('meeting')) return '📅';
  if (n.includes('stock') || n.includes('crypto')) return '📈';
  if (n.includes('health') || n.includes('fitness')) return '💪';
  return '✨';
}


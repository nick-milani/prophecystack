import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { extractAllFields } from '@/lib/output-schema/field-discovery';
import { autoAssignMapping, cleanDisplayMapping, type DisplayMapping } from '@/lib/output-schema/auto-assign';
import { applyDisplayMapping } from '@/lib/output-schema/apply-display-mapping';
import type { DiscoveredField } from '@/lib/output-schema/field-discovery';

/**
 * GET /api/prophecies/:id/runs
 * 
 * Get run history for a prophecy.
 * Supports pagination via ?limit and ?offset query params.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:read') || await checkPermission(auth, 'api:prophecies') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;

    // Parse query params
    const searchParams = req.nextUrl.searchParams;
    const limit = Math.min(parseInt(searchParams.get('limit') || '10'), 50);
    const offset = parseInt(searchParams.get('offset') || '0');

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // Verify prophecy exists and user has access
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      select: { id: true, workspaceId: true, outputMappingJson: true },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check workspace access
    if (!accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      if (!auth.apiKey) {
        const membership = await prisma.workspaceMembership.findFirst({
          where: { userId: auth.userId, workspaceId: prophecy.workspaceId },
        });
        if (!membership) {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }
      } else {
        return NextResponse.json({ error: 'Access denied' }, { status: 403 });
      }
    }

    // Fetch runs with pagination
    const [runs, total] = await Promise.all([
      prisma.prophecyRun.findMany({
        where: { prophecyId },
        orderBy: { startedAt: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true,
          status: true,
          startedAt: true,
          completedAt: true,
          triggerType: true,
          environmentId: true,
          errorMessage: true,
          outputs: true,
          steps: true,
        },
      }),
      prisma.prophecyRun.count({ where: { prophecyId } }),
    ]);

    // Get saved display mapping if exists (optional - user customization)
    const rawSavedMapping = prophecy?.outputMappingJson as any;
    // Clean up any legacy template syntax from saved mapping
    const savedMapping = rawSavedMapping ? cleanDisplayMapping(rawSavedMapping) : null;
    
    // Format runs with simplified structure
    const formattedRuns = runs.map((run) => {
      const outputs = run.outputs as Record<string, any> | null;
      
      // Handle failed runs
      if (run.status === 'failed') {
        return {
          id: run.id,
          status: run.status,
          startedAt: run.startedAt,
          completedAt: run.completedAt,
          output: outputs || {},
          fields: [] as DiscoveredField[],
          display: {
            style: 'text' as const,
            headline: 'Run failed',
            preview: run.errorMessage || 'Execution failed',
          } as DisplayMapping,
        };
      }

      // Extract all fields from output
      const fields: DiscoveredField[] = outputs && typeof outputs === 'object' && Object.keys(outputs).length > 0
        ? extractAllFields(outputs)
        : [];

      // Auto-assign mapping (use saved mapping if exists, otherwise auto-assign)
      const display: DisplayMapping = savedMapping || autoAssignMapping(fields);

      // Apply the display mapping to get rendered content (for mobile compatibility)
      const rendered = outputs && typeof outputs === 'object' && Object.keys(outputs).length > 0
        ? applyDisplayMapping(display, outputs)
        : { headline: null, preview: null, fullContent: null, items: null, stats: null, images: null };

      // Calculate duration if both timestamps exist
      const durationMs = run.completedAt && run.startedAt 
        ? new Date(run.completedAt).getTime() - new Date(run.startedAt).getTime()
        : null;

      return {
        id: run.id,
        status: run.status,
        startedAt: run.startedAt,
        completedAt: run.completedAt,
        durationMs,
        triggeredBy: run.triggerType,
        environmentId: run.environmentId,
        // Raw output from all steps (merged)
        output: outputs || {},
        // All discovered fields
        fields,
        // Auto-suggested display mapping
        display,
        // Pre-rendered content for mobile (backward compatibility)
        headline: rendered.headline,
        preview: rendered.preview,
        fullContent: rendered.fullContent,
        items: rendered.items?.map(item => ({
          icon: item.icon || 'circle',
          emoji: item.emoji,
          label: item.label,
          sublabel: item.sublabel,
          image: item.image,
        })) || null,
        stats: rendered.stats?.map(stat => ({
          value: stat.value,
          label: stat.label,
          emoji: stat.emoji,
          trend: stat.trend,
        })) || null,
        images: rendered.images,
        resultType: display.itemsSource ? 'items' : display.statsSource ? 'stats' : display.imagesSource ? 'images' : 'text',
      };
    });

    return NextResponse.json({
      runs: formattedRuns,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + runs.length < total,
      },
    });
  } catch (error) {
    console.error('Error fetching prophecy runs:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}


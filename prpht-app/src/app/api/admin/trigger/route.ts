import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { nanoid } from 'nanoid';
import { randomUUID } from 'crypto';
import { getWebhookUrl } from '@/lib/utils/app-url';

/**
 * POST /api/admin/trigger
 * Manually trigger a prophecy with optional payload (admin only)
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { prophecyId, triggerId, payload, triggerType = 'manual' } = body;

    if (!prophecyId) {
      return NextResponse.json({ error: 'prophecyId is required' }, { status: 400 });
    }

    // Check if user is admin/owner of the workspace containing this prophecy
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: {
              userId: session.user.id,
              role: { in: ['owner', 'admin'] },
            },
          },
        },
      },
      include: {
        workspace: {
          select: { id: true, name: true },
        },
        triggers: {
          where: triggerId ? { id: triggerId } : {},
          take: 1,
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json(
        { error: 'Prophecy not found or you do not have admin access' },
        { status: 404 }
      );
    }

    const runId = randomUUID();
    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId,
        workspaceId: prophecy.workspaceId,
        createdByUserId: session.user.id,
        triggerType: 'manual',
        isTestRun: false,
        status: 'pending',
        triggerMetadata: payload ? { trigger_payload: payload } : undefined,
      },
    });

    await emitProphecyRunRequested({
      runId,
      prophecyId,
      workspaceId: prophecy.workspaceId,
      userId: session.user.id,
      triggerType: 'manual',
      isTestRun: false,
      triggerMetadata: payload ? { trigger_payload: payload } : undefined,
    });

    if (triggerId && prophecy.triggers.length > 0) {
      await prisma.prophecyTrigger.update({
        where: { id: triggerId },
        data: {
          lastTriggeredAt: new Date(),
          triggerCount: { increment: 1 },
        },
      });
    }

    return NextResponse.json({
      success: true,
      runId,
      status: 'pending',
      prophecyName: prophecy.name,
      workspaceName: prophecy.workspace.name,
      triggerType: 'manual',
      message: 'Run queued. Poll GET /api/runs/[runId] for status.',
    });
  } catch (error: unknown) {
    console.error('Manual trigger error:', error);
    const message = error instanceof Error ? error.message : 'Trigger failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * GET /api/admin/trigger
 * Get all triggerable prophecies for the admin panel
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get all workspaces where user is admin/owner
    const adminWorkspaces = await prisma.workspaceMembership.findMany({
      where: {
        userId: session.user.id,
        role: { in: ['owner', 'admin'] },
      },
      select: { workspaceId: true, workspace: { select: { id: true, name: true, slug: true } } },
    });

    if (adminWorkspaces.length === 0) {
      return NextResponse.json({
        prophecies: [],
        message: 'No workspaces with admin access',
      });
    }

    const workspaceIds = adminWorkspaces.map((w: { workspaceId: string }) => w.workspaceId);

    // Get all prophecies in those workspaces with their triggers
    const prophecies = await prisma.prophecy.findMany({
      where: {
        workspaceId: { in: workspaceIds },
      },
      include: {
        workspace: {
          select: { id: true, name: true, slug: true },
        },
        triggers: {
          include: {
            environment: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        steps: {
          select: { id: true, stepName: true, stepOrder: true },
          orderBy: { stepOrder: 'asc' },
        },
      },
      orderBy: [{ workspace: { name: 'asc' } }, { name: 'asc' }],
    });

    // Generate sample payloads for each trigger type
    const transformedProphecies = prophecies.map((p: any) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      status: p.status,
      workspace: p.workspace,
      stepCount: p.steps.length,
      steps: p.steps.map((s: any) => ({ id: s.id, name: s.stepName, order: s.stepOrder })),
      triggers: p.triggers.map((t: any) => ({
        id: t.id,
        type: t.triggerType,
        name: t.name,
        isEnabled: t.isEnabled,
        environment: t.environment,
        webhookUrl: t.webhookPath ? getWebhookUrl(t.webhookPath) : null,
        apiPath: t.apiPath,
        cronExpression: t.cronExpression,
        intervalMinutes: t.intervalMinutes,
        eventSource: t.eventSource,
        lastTriggeredAt: t.lastTriggeredAt,
        triggerCount: t.triggerCount,
        // Sample payload for this trigger type
        samplePayload: generateSamplePayload(t.triggerType, p.name),
      })),
      // Generate a default trigger if no triggers configured
      canTriggerManually: true,
      samplePayload: generateSamplePayload('manual', p.name),
    }));

    return NextResponse.json({
      prophecies: transformedProphecies,
      workspaces: adminWorkspaces.map((w: any) => w.workspace),
    });
  } catch (error) {
    console.error('Failed to fetch triggerable prophecies:', error);
    return NextResponse.json({ error: 'Failed to fetch data' }, { status: 500 });
  }
}

// Generate sample payload based on trigger type
function generateSamplePayload(
  triggerType: string,
  prophecyName: string
): Record<string, unknown> {
  const basePayload = {
    triggered_at: new Date().toISOString(),
    triggered_by: 'admin_manual',
    prophecy: prophecyName,
  };

  switch (triggerType) {
    case 'webhook':
      return {
        ...basePayload,
        event: 'sample_event',
        data: {
          id: nanoid(8),
          message: 'Sample webhook payload',
          metadata: {},
        },
      };
    case 'api':
      return {
        ...basePayload,
        request: {
          method: 'POST',
          params: {},
          body: { action: 'sample_action' },
        },
      };
    case 'event':
      return {
        ...basePayload,
        event_type: 'sample.event',
        event_data: {
          source: 'manual_trigger',
          timestamp: Date.now(),
        },
      };
    case 'schedule':
      return {
        ...basePayload,
        scheduled_time: new Date().toISOString(),
        schedule_type: 'manual_override',
      };
    default:
      return basePayload;
  }
}

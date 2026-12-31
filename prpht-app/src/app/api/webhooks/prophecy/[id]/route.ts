import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import { randomUUID } from 'crypto';

/**
 * POST /api/webhooks/prophecy/[id]
 * Webhook trigger for prophecy execution
 * 
 * This endpoint can be called by external services to trigger a prophecy.
 * No authentication required, but the prophecy must be active.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: prophecyId } = await params;

    // Get the prophecy - only active prophecies can be triggered via webhook
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        status: 'active', // Only active prophecies can be triggered via webhook
      },
      include: {
        workspace: true,
      },
    });

    if (!prophecy) {
      // Check if prophecy exists but is paused
      const pausedProphecy = await prisma.prophecy.findUnique({
        where: { id: prophecyId },
        select: { status: true },
      });
      
      if (pausedProphecy?.status === 'paused') {
        return NextResponse.json(
          { error: 'Prophecy is paused and cannot be triggered' },
          { status: 403 }
        );
      }
      
      return NextResponse.json(
        { error: 'Prophecy not found or not active' },
        { status: 404 }
      );
    }

    // Parse webhook payload
    let payload: unknown = null;
    try {
      payload = await req.json();
    } catch {
      // Allow empty payload
    }

    const externalEvent = await prisma.externalEvent.create({
      data: {
        workspaceId: prophecy.workspaceId,
        integrationAccountId: prophecy.sourceIntegrationId || '',
        provider: 'webhook',
        providerEventId: `webhook-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        eventType: 'webhook_trigger',
        payload: payload as any,
        processingStatus: 'pending',
      },
    });

    const runId = randomUUID();
    const triggerMetadata = {
      externalEventId: externalEvent.id,
      payload: payload as object,
      receivedAt: new Date().toISOString(),
    };

    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId,
        workspaceId: prophecy.workspaceId,
        triggerType: 'webhook',
        isTestRun: false,
        status: 'pending',
        triggerMetadata: triggerMetadata as object,
      },
    });

    await emitProphecyRunRequested({
      runId,
      prophecyId,
      workspaceId: prophecy.workspaceId,
      triggerType: 'webhook',
      isTestRun: false,
      triggerMetadata,
    });

    await prisma.externalEvent.update({
      where: { id: externalEvent.id },
      data: { processingStatus: 'processing', processedAt: new Date() },
    });

    return NextResponse.json({
      accepted: true,
      runId,
      status: 'pending',
      message: 'Run queued. Poll GET /api/runs/[runId] for status.',
    });

  } catch (error: any) {
    console.error('Webhook execution error:', error);
    return NextResponse.json(
      { error: error.message || 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/webhooks/prophecy/[id]
 * Returns webhook info and health check
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: prophecyId } = await params;

    const prophecy = await prisma.prophecy.findFirst({
      where: { id: prophecyId },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    return NextResponse.json({
      prophecyId: prophecy.id,
      name: prophecy.name,
      status: prophecy.status,
      webhookActive: prophecy.status === 'active',
      message: prophecy.status === 'active'
        ? 'Webhook is active and ready to receive events'
        : 'Prophecy is not active - webhook triggers will be ignored',
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to get webhook info' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import {
  validateApiKey,
  hasPermission,
  checkApiKeyRateLimit,
} from '@/lib/api-keys';
import { randomUUID } from 'crypto';

interface RouteParams {
  params: Promise<{ path: string }>;
}

/**
 * POST /api/services/[path]
 * API endpoint for triggering prophecies programmatically
 * Requires API key authentication
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const startTime = Date.now();
  const { path: apiPath } = await params;

  try {
    // Find the trigger by API path
    const trigger = await prisma.prophecyTrigger.findUnique({
      where: { apiPath },
      include: {
        prophecy: {
          select: { id: true, name: true, status: true, workspaceId: true },
        },
        environment: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (!trigger) {
      return NextResponse.json({ error: 'API endpoint not found' }, { status: 404 });
    }

    // Check if trigger is enabled
    if (!trigger.isEnabled) {
      return NextResponse.json({ error: 'API endpoint is disabled' }, { status: 403 });
    }

    // Check if prophecy is active
    if (trigger.prophecy.status !== 'active') {
      return NextResponse.json({ error: 'Prophecy is not active' }, { status: 403 });
    }

    // Validate API key if required
    if (trigger.apiKeyRequired) {
      const authHeader = request.headers.get('Authorization');
      const apiKey = authHeader?.replace(/^Bearer\s+/i, '');

      if (!apiKey) {
        return NextResponse.json(
          { error: 'API key required' },
          { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } }
        );
      }

      // Validate the API key
      const validation = await validateApiKey(apiKey);

      if (!validation.valid) {
        return NextResponse.json(
          { error: validation.error || 'Invalid API key' },
          { status: 401 }
        );
      }

      // Check if key belongs to the right workspace
      if (validation.apiKey!.workspaceId !== trigger.prophecy.workspaceId) {
        return NextResponse.json(
          { error: 'API key not authorized for this workspace' },
          { status: 403 }
        );
      }

      // Check permissions
      if (!hasPermission(validation.apiKey!.permissions, trigger.prophecyId)) {
        return NextResponse.json(
          { error: 'API key not authorized for this prophecy' },
          { status: 403 }
        );
      }

      // Check rate limit
      const rateCheck = checkApiKeyRateLimit(
        validation.apiKey!.id,
        validation.apiKey!.rateLimit
      );

      if (!rateCheck.allowed) {
        return NextResponse.json(
          { error: 'Rate limit exceeded' },
          {
            status: 429,
            headers: {
              'Retry-After': String(Math.ceil((rateCheck.resetAt - Date.now()) / 1000)),
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Reset': String(Math.floor(rateCheck.resetAt / 1000)),
            },
          }
        );
      }
    }

    // Parse request payload
    let payload: unknown = null;
    try {
      const body = await request.text();
      if (body) {
        payload = JSON.parse(body);
      }
    } catch {
      // Allow non-JSON or empty payload
    }

    const runId = randomUUID();
    const triggerMetadata = {
      apiPath,
      receivedAt: new Date().toISOString(),
      payload: payload as object,
    };

    await prisma.prophecyRun.create({
      data: {
        id: runId,
        prophecyId: trigger.prophecyId,
        workspaceId: trigger.prophecy.workspaceId,
        environmentId: trigger.environmentId,
        triggerType: 'webhook',
        isTestRun: false,
        status: 'pending',
        triggerMetadata: triggerMetadata as object,
      },
    });

    await emitProphecyRunRequested({
      runId,
      prophecyId: trigger.prophecyId,
      workspaceId: trigger.prophecy.workspaceId,
      environmentId: trigger.environmentId,
      triggerType: 'webhook',
      isTestRun: false,
      triggerMetadata,
    });

    await prisma.prophecyTrigger.update({
      where: { id: trigger.id },
      data: {
        lastTriggeredAt: new Date(),
        triggerCount: { increment: 1 },
      },
    });

    const duration = Date.now() - startTime;

    return NextResponse.json({
      accepted: true,
      runId,
      status: 'pending',
      environment: trigger.environment.name,
      duration: `${duration}ms`,
      message: 'Run queued. Poll GET /api/runs/[runId] for status.',
    }, { status: 202 });
  } catch (error: unknown) {
    console.error('[API Service] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Service execution failed';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

/**
 * GET /api/services/[path]
 * Get API endpoint info
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { path: apiPath } = await params;

  try {
    const trigger = await prisma.prophecyTrigger.findUnique({
      where: { apiPath },
      select: {
        id: true,
        isEnabled: true,
        apiKeyRequired: true,
        responseMode: true,
        prophecy: {
          select: { name: true, status: true },
        },
        environment: {
          select: { name: true, slug: true },
        },
      },
    });

    if (!trigger) {
      return NextResponse.json({ error: 'API endpoint not found' }, { status: 404 });
    }

    return NextResponse.json({
      apiPath,
      prophecyName: trigger.prophecy.name,
      prophecyStatus: trigger.prophecy.status,
      environment: trigger.environment.name,
      isEnabled: trigger.isEnabled,
      apiKeyRequired: trigger.apiKeyRequired,
      responseMode: trigger.responseMode || 'async',
      ready: trigger.isEnabled && trigger.prophecy.status === 'active',
    });
  } catch (error: unknown) {
    console.error('[API Service] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to get API info';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

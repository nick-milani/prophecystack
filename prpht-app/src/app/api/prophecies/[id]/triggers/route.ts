import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { nanoid } from 'nanoid';
import crypto, { randomUUID } from 'crypto';
import { getWebhookUrl } from '@/lib/utils/app-url';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/prophecies/[id]/triggers
 * List all triggers for a prophecy
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const { searchParams } = new URL(request.url);
    const environmentId = searchParams.get('environmentId');

    // Verify user has access to this prophecy
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      select: { id: true, workspaceId: true },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found or access denied' }, { status: 404 });
    }

    // Get triggers, optionally filtered by environment
    const triggers = await prisma.prophecyTrigger.findMany({
      where: {
        prophecyId,
        ...(environmentId ? { environmentId } : {}),
      },
      include: {
        environment: {
          select: { id: true, name: true, slug: true, isProduction: true },
        },
      },
      orderBy: [{ environment: { sortOrder: 'asc' } }, { triggerType: 'asc' }],
    });

    // Transform for frontend
    const transformed = triggers.map((trigger) => ({
      id: trigger.id,
      prophecyId: trigger.prophecyId,
      environmentId: trigger.environmentId,
      environment: trigger.environment,
      triggerType: trigger.triggerType,
      name: trigger.name,
      isEnabled: trigger.isEnabled,
      // Schedule fields
      cronExpression: trigger.cronExpression,
      timezone: trigger.timezone,
      intervalMinutes: trigger.intervalMinutes,
      // Webhook fields
      webhookPath: trigger.webhookPath,
      webhookUrl: trigger.webhookPath ? getWebhookUrl(trigger.webhookPath) : null,
      authType: trigger.authType,
      // Event fields
      eventSource: trigger.eventSource,
      eventTypes: trigger.eventTypes,
      // API fields
      apiPath: trigger.apiPath,
      apiKeyRequired: trigger.apiKeyRequired,
      responseMode: trigger.responseMode,
      // Metadata
      lastTriggeredAt: trigger.lastTriggeredAt,
      triggerCount: trigger.triggerCount,
      createdAt: trigger.createdAt,
      updatedAt: trigger.updatedAt,
    }));

    return NextResponse.json(transformed);
  } catch (error) {
    console.error('Failed to fetch triggers:', error);
    return NextResponse.json(
      { error: 'Failed to fetch triggers' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/prophecies/[id]/triggers
 * Create a new trigger for a prophecy
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const body = await request.json();
    const {
      environmentId,
      triggerType,
      name,
      isEnabled = true,
      // Schedule
      cronExpression,
      timezone,
      intervalMinutes,
      // Webhook
      authType,
      webhookSecret,
      // Event
      eventSource,
      eventTypes,
      // API
      apiKeyRequired,
      responseMode,
    } = body;

    // Validate required fields
    if (!environmentId || !triggerType) {
      return NextResponse.json(
        { error: 'Missing required fields: environmentId, triggerType' },
        { status: 400 }
      );
    }

    // Validate trigger type
    const validTypes = ['schedule', 'webhook', 'event', 'api'];
    if (!validTypes.includes(triggerType)) {
      return NextResponse.json(
        { error: `Invalid trigger type. Must be one of: ${validTypes.join(', ')}` },
        { status: 400 }
      );
    }

    // Verify user has access to this prophecy and the workspace
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      select: { id: true, workspaceId: true },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found or access denied' }, { status: 404 });
    }

    // Verify environment belongs to same workspace
    const environment = await prisma.environment.findFirst({
      where: {
        id: environmentId,
        workspaceId: prophecy.workspaceId,
      },
      select: { id: true, slug: true },
    });

    if (!environment) {
      return NextResponse.json({ error: 'Environment not found' }, { status: 404 });
    }

    // Check for existing trigger of same type in this environment
    const existingTrigger = await prisma.prophecyTrigger.findUnique({
      where: {
        prophecyId_environmentId_triggerType: {
          prophecyId,
          environmentId,
          triggerType,
        },
      },
    });

    if (existingTrigger) {
      return NextResponse.json(
        { error: `A ${triggerType} trigger already exists for this prophecy in this environment` },
        { status: 409 }
      );
    }

    // Build trigger data based on type
    const triggerData: Record<string, unknown> = {
      id: randomUUID(),
      prophecyId,
      workspaceId: prophecy.workspaceId,
      environmentId,
      triggerType,
      name: name || `${triggerType.charAt(0).toUpperCase() + triggerType.slice(1)} Trigger`,
      isEnabled,
    };

    // Type-specific fields
    if (triggerType === 'schedule') {
      if (!cronExpression && !intervalMinutes) {
        return NextResponse.json(
          { error: 'Schedule triggers require cronExpression or intervalMinutes' },
          { status: 400 }
        );
      }
      if (intervalMinutes && intervalMinutes < 5) {
        return NextResponse.json(
          { error: 'Minimum interval is 5 minutes' },
          { status: 400 }
        );
      }
      triggerData.cronExpression = cronExpression;
      triggerData.timezone = timezone || 'UTC';
      triggerData.intervalMinutes = intervalMinutes;
    }

    if (triggerType === 'webhook') {
      // Generate unique webhook path with environment suffix
      const uniqueId = nanoid(10);
      const webhookPath = `${uniqueId}_${environment.slug}`;
      triggerData.webhookPath = webhookPath;
      triggerData.authType = authType || 'none';
      
      // Prepare secret for webhook (will be stored in environment after trigger creation)
      if (authType === 'hmac') {
        // Prepare secret value
        const secretValue = webhookSecret || `whsec_${nanoid(32)}`;
        // Store hash in trigger for backward compatibility
        triggerData.webhookSecret = crypto.createHash('sha256').update(secretValue).digest('hex');
        // Store the raw secret temporarily to save to environment after creation
        (triggerData as any)._webhookSecretRaw = secretValue;
      } else {
        // No auth - no secret needed
        triggerData.webhookSecret = null;
      }
    }

    if (triggerType === 'event') {
      if (!eventSource) {
        return NextResponse.json(
          { error: 'Event triggers require eventSource' },
          { status: 400 }
        );
      }
      triggerData.eventSource = eventSource;
      triggerData.eventTypes = eventTypes || [];
    }

    if (triggerType === 'api') {
      // Generate unique API path
      const uniqueId = nanoid(10);
      triggerData.apiPath = `${uniqueId}_${environment.slug}`;
      triggerData.apiKeyRequired = apiKeyRequired ?? true;
      triggerData.responseMode = responseMode || 'async';
    }

    // Remove temporary field before creating trigger
    const { _webhookSecretRaw, ...cleanTriggerData } = triggerData as any;

    const trigger = await prisma.prophecyTrigger.create({
      data: cleanTriggerData,
      include: {
        environment: {
          select: { id: true, name: true, slug: true, isProduction: true },
        },
      },
    });

    // Store webhook secret in environment secrets (consistent with other secrets)
    if (triggerType === 'webhook' && triggerData.authType === 'hmac' && _webhookSecretRaw) {
      try {
        const env = await prisma.environment.findUnique({
          where: { id: environmentId },
        });
        if (env) {
          // Ensure secrets is a proper object
          const existingSecrets = env.secrets && typeof env.secrets === 'object' 
            ? (env.secrets as Record<string, string>)
            : {};
          const secretKey = `WEBHOOK_SECRET_${trigger.webhookPath}`;
          const updatedSecrets = { ...existingSecrets, [secretKey]: _webhookSecretRaw };
          await prisma.environment.update({
            where: { id: environmentId },
            data: { secrets: updatedSecrets as any },
          });
        }
      } catch (secretError) {
        console.error('Failed to store webhook secret in environment:', secretError);
        // Don't fail the trigger creation if secret storage fails - log and continue
        // The secret can be added manually later via environment variables UI
      }
    }

    // For webhook triggers, we need to return the secret once (it won't be retrievable later)
    const response: Record<string, unknown> = {
      id: trigger.id,
      prophecyId: trigger.prophecyId,
      environmentId: trigger.environmentId,
      environment: trigger.environment,
      triggerType: trigger.triggerType,
      name: trigger.name,
      isEnabled: trigger.isEnabled,
      cronExpression: trigger.cronExpression,
      timezone: trigger.timezone,
      intervalMinutes: trigger.intervalMinutes,
      webhookPath: trigger.webhookPath,
      webhookUrl: trigger.webhookPath ? getWebhookUrl(trigger.webhookPath) : null,
      authType: trigger.authType,
      eventSource: trigger.eventSource,
      eventTypes: trigger.eventTypes,
      apiPath: trigger.apiPath,
      apiKeyRequired: trigger.apiKeyRequired,
      responseMode: trigger.responseMode,
      createdAt: trigger.createdAt,
    };

    // Only include the raw secret on creation for webhooks
    if (triggerType === 'webhook' && triggerData.authType === 'hmac' && _webhookSecretRaw) {
      response.webhookSecret = _webhookSecretRaw; // Return the raw secret only once
    }

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error('Failed to create trigger:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to create trigger';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

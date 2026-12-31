import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { nanoid } from 'nanoid';
import crypto from 'crypto';
import { getWebhookUrl } from '@/lib/utils/app-url';

interface RouteParams {
  params: Promise<{ id: string; triggerId: string }>;
}

/**
 * GET /api/prophecies/[id]/triggers/[triggerId]
 * Get a specific trigger
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId, triggerId } = await params;

    // Verify user has access
    const trigger = await prisma.prophecyTrigger.findFirst({
      where: {
        id: triggerId,
        prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      include: {
        environment: {
          select: { id: true, name: true, slug: true, isProduction: true },
        },
      },
    });

    if (!trigger) {
      return NextResponse.json({ error: 'Trigger not found or access denied' }, { status: 404 });
    }

    return NextResponse.json({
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
      hasWebhookSecret: !!trigger.webhookSecret,
      eventSource: trigger.eventSource,
      eventTypes: trigger.eventTypes,
      apiPath: trigger.apiPath,
      apiKeyRequired: trigger.apiKeyRequired,
      responseMode: trigger.responseMode,
      lastTriggeredAt: trigger.lastTriggeredAt,
      triggerCount: trigger.triggerCount,
      createdAt: trigger.createdAt,
      updatedAt: trigger.updatedAt,
    });
  } catch (error) {
    console.error('Failed to fetch trigger:', error);
    return NextResponse.json(
      { error: 'Failed to fetch trigger' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/prophecies/[id]/triggers/[triggerId]
 * Update a trigger
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId, triggerId } = await params;
    const body = await request.json();

    // Verify user has access
    const existingTrigger = await prisma.prophecyTrigger.findFirst({
      where: {
        id: triggerId,
        prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
    });

    if (!existingTrigger) {
      return NextResponse.json({ error: 'Trigger not found or access denied' }, { status: 404 });
    }

    // Build update data
    const updateData: Record<string, unknown> = {};

    // Common fields
    if (body.name !== undefined) updateData.name = body.name;
    if (body.isEnabled !== undefined) updateData.isEnabled = body.isEnabled;

    // Schedule fields
    if (existingTrigger.triggerType === 'schedule') {
      if (body.cronExpression !== undefined) updateData.cronExpression = body.cronExpression;
      if (body.timezone !== undefined) updateData.timezone = body.timezone;
      if (body.intervalMinutes !== undefined) {
        if (body.intervalMinutes < 5) {
          return NextResponse.json(
            { error: 'Minimum interval is 5 minutes' },
            { status: 400 }
          );
        }
        updateData.intervalMinutes = body.intervalMinutes;
      }
    }

    // Webhook fields
    if (existingTrigger.triggerType === 'webhook') {
      if (body.authType !== undefined) {
        updateData.authType = body.authType;
        // If changing to 'none', clear secret from environment
        if (body.authType === 'none') {
          updateData.webhookSecret = null;
          // Remove from environment secrets
          const env = await prisma.environment.findUnique({
            where: { id: existingTrigger.environmentId },
          });
          if (env) {
            const secrets = ((env as any)?.secrets as Record<string, string>) || {};
            const secretKey = `WEBHOOK_SECRET_${existingTrigger.webhookPath}`;
            delete secrets[secretKey];
            await prisma.environment.update({
              where: { id: existingTrigger.environmentId },
              data: { secrets },
            });
          }
        }
      }
      // Update secret in environment if provided
      if (body.webhookSecret !== undefined && body.webhookSecret !== null && body.webhookSecret !== '') {
        const env = await prisma.environment.findUnique({
          where: { id: existingTrigger.environmentId },
        });
        if (env) {
          const secrets = ((env as any)?.secrets as Record<string, string>) || {};
          const secretKey = `WEBHOOK_SECRET_${existingTrigger.webhookPath}`;
          secrets[secretKey] = body.webhookSecret;
          await prisma.environment.update({
            where: { id: existingTrigger.environmentId },
            data: { secrets },
          });
          // Also update hash in trigger for backward compatibility
          updateData.webhookSecret = crypto.createHash('sha256').update(body.webhookSecret).digest('hex');
        }
      } else if (body.authType === 'hmac' && !existingTrigger.webhookSecret) {
        // If switching to HMAC but no secret provided and none exists, generate one
        const env = await prisma.environment.findUnique({
          where: { id: existingTrigger.environmentId },
        });
        if (env) {
          const secrets = ((env as any)?.secrets as Record<string, string>) || {};
          const secretKey = `WEBHOOK_SECRET_${existingTrigger.webhookPath}`;
          const secret = `whsec_${nanoid(32)}`;
          secrets[secretKey] = secret;
          await prisma.environment.update({
            where: { id: existingTrigger.environmentId },
            data: { secrets },
          });
          updateData.webhookSecret = crypto.createHash('sha256').update(secret).digest('hex');
        }
      }
      // Regenerate secret if requested (legacy support)
      if (body.regenerateSecret === true) {
        const env = await prisma.environment.findUnique({
          where: { id: existingTrigger.environmentId },
        });
        if (env) {
          const secrets = ((env as any)?.secrets as Record<string, string>) || {};
          const secretKey = `WEBHOOK_SECRET_${existingTrigger.webhookPath}`;
        const secret = `whsec_${nanoid(32)}`;
          secrets[secretKey] = secret;
          await prisma.environment.update({
            where: { id: existingTrigger.environmentId },
            data: { secrets },
          });
        updateData.webhookSecret = crypto.createHash('sha256').update(secret).digest('hex');
        }
      }
    }

    // Event fields
    if (existingTrigger.triggerType === 'event') {
      if (body.eventSource !== undefined) updateData.eventSource = body.eventSource;
      if (body.eventTypes !== undefined) updateData.eventTypes = body.eventTypes;
    }

    // API fields
    if (existingTrigger.triggerType === 'api') {
      if (body.apiKeyRequired !== undefined) updateData.apiKeyRequired = body.apiKeyRequired;
      if (body.responseMode !== undefined) updateData.responseMode = body.responseMode;
    }

    const trigger = await prisma.prophecyTrigger.update({
      where: { id: triggerId },
      data: updateData as any,
      include: {
        environment: {
          select: { id: true, name: true, slug: true, isProduction: true },
        },
      },
    });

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
      hasWebhookSecret: !!trigger.webhookSecret,
      eventSource: trigger.eventSource,
      eventTypes: trigger.eventTypes,
      apiPath: trigger.apiPath,
      apiKeyRequired: trigger.apiKeyRequired,
      responseMode: trigger.responseMode,
      updatedAt: trigger.updatedAt,
    };

    // Include new secret if it was regenerated
    if (body.regenerateSecret === true && existingTrigger.triggerType === 'webhook') {
      response.webhookSecret = `whsec_${nanoid(32)}`; // Generate new secret to return
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error('Failed to update trigger:', error);
    return NextResponse.json(
      { error: 'Failed to update trigger' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/prophecies/[id]/triggers/[triggerId]
 * Delete a trigger
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId, triggerId } = await params;

    // Verify user has access
    const trigger = await prisma.prophecyTrigger.findFirst({
      where: {
        id: triggerId,
        prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
    });

    if (!trigger) {
      return NextResponse.json({ error: 'Trigger not found or access denied' }, { status: 404 });
    }

    await prisma.prophecyTrigger.delete({
      where: { id: triggerId },
    });

    return NextResponse.json({ success: true, message: 'Trigger deleted' });
  } catch (error) {
    console.error('Failed to delete trigger:', error);
    return NextResponse.json(
      { error: 'Failed to delete trigger' },
      { status: 500 }
    );
  }
}

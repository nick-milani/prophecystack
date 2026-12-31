import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { emitProphecyRunRequested } from '@/lib/inngest/emit-run';
import crypto, { randomUUID } from 'crypto';

// Disable body parsing to get raw body for signature verification
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteParams {
  params: Promise<{ path: string }>;
}

// Simple in-memory rate limiting (in production, use Redis)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const DEFAULT_RATE_LIMIT = 60; // requests per minute

function checkRateLimit(key: string, limit: number = DEFAULT_RATE_LIMIT): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  
  if (entry.count >= limit) {
    return false;
  }
  
  entry.count++;
  return true;
}

/**
 * Verify HMAC signature (generic format: sha256=...)
 */
function verifyHmacSignature(
  payload: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature) return false;
  
  // Support multiple signature formats
  // X-Prpht-Signature: sha256=...
  // X-Hub-Signature-256: sha256=...
  const match = signature.match(/^sha256=(.+)$/);
  if (!match) return false;
  
  const expectedSig = match[1];
  const computedSig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  
  return crypto.timingSafeEqual(
    Buffer.from(expectedSig, 'hex'),
    Buffer.from(computedSig, 'hex')
  );
}

/**
 * Verify Stripe webhook signature
 * Stripe format: t=timestamp,v1=signature (comma-separated pairs)
 */
function verifyStripeSignature(
  payload: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature) return false;
  
  // Parse Stripe signature format: t=timestamp,v1=signature
  const pairs: Record<string, string> = {};
  signature.split(',').forEach(pair => {
    const [key, value] = pair.split('=');
    if (key && value) pairs[key] = value;
  });
  
  const timestamp = pairs.t;
  const signatureValue = pairs.v1;
  
  if (!timestamp || !signatureValue) return false;
  
  // Stripe signs: timestamp + '.' + payload
  const signedPayload = `${timestamp}.${payload}`;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');
  
  return crypto.timingSafeEqual(
    Buffer.from(signatureValue, 'hex'),
    Buffer.from(expectedSig, 'hex')
  );
}

/**
 * POST /api/webhooks/p/[path]
 * Enhanced webhook endpoint with HMAC verification and environment-aware execution
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const startTime = Date.now();
  
  try {
  const { path: webhookPath } = await params;
  
    if (!webhookPath) {
      return NextResponse.json(
        { error: 'Webhook path is required' },
        { status: 400 }
      );
    }
    
    // Log incoming request for debugging
    console.log(`[Webhook] POST request received: path=${webhookPath}, method=${request.method}`);
    // Find the trigger by webhook path
    const trigger = await prisma.prophecyTrigger.findUnique({
      where: { webhookPath },
      include: {
        prophecy: {
          select: { id: true, name: true, status: true, workspaceId: true },
        },
        environment: {
          select: { id: true, name: true, slug: true, isProduction: true },
        },
      },
    });

    if (!trigger) {
      return NextResponse.json(
        { error: 'Webhook not found' },
        { status: 404 }
      );
    }

    // Check if trigger is enabled
    if (!trigger.isEnabled) {
      return NextResponse.json(
        { error: 'Webhook is disabled' },
        { status: 403 }
      );
    }

    // Check if prophecy is active
    if (trigger.prophecy.status !== 'active') {
      return NextResponse.json(
        { error: 'Prophecy is not active' },
        { status: 403 }
      );
    }

    // Rate limiting
    if (!checkRateLimit(webhookPath)) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    // Get raw body for signature verification
    // Important: Must get raw body before any parsing for signature verification
    const rawBody = await request.text();
    
    // Verify HMAC signature if configured
    if (trigger.authType === 'hmac') {
      // Get webhook secret from environment secrets (consistent with other secrets)
      const environment = await prisma.environment.findUnique({
        where: { id: trigger.environmentId },
        select: { secrets: true },
      });
      
      const envSecrets = (environment?.secrets as Record<string, string>) || {};
      // Look up secret by webhook path (stored as WEBHOOK_SECRET_${webhookPath})
      const secretKey = `WEBHOOK_SECRET_${webhookPath}`;
      const webhookSecret = envSecrets[secretKey] 
        || envSecrets['WEBHOOK_SECRET'] // Fallback to generic
        || process.env.WEBHOOK_SECRET; // Fallback to env var
      
      console.log(`[Webhook] Secret lookup: key=${secretKey}, found=${!!envSecrets[secretKey]}, fallback=${!!envSecrets['WEBHOOK_SECRET']}, envVar=${!!process.env.WEBHOOK_SECRET}`);
      
      if (!webhookSecret) {
        console.error(`[Webhook] No webhook secret configured. Available keys: ${Object.keys(envSecrets).join(', ')}`);
        return NextResponse.json(
          { error: 'Webhook secret not configured' },
          { status: 500 }
        );
      }
      
      // Try Stripe signature first (Stripe-Signature header)
      const stripeSignature = request.headers.get('Stripe-Signature');
      console.log(`[Webhook] Signature check: Stripe-Signature=${!!stripeSignature}, X-Prpht-Signature=${!!request.headers.get('X-Prpht-Signature')}, X-Hub-Signature-256=${!!request.headers.get('X-Hub-Signature-256')}`);
      
      if (stripeSignature) {
        const isValid = verifyStripeSignature(rawBody, stripeSignature, webhookSecret);
        if (!isValid) {
          console.error(`[Webhook] Invalid Stripe signature. Body length=${rawBody.length}, signature=${stripeSignature.substring(0, 50)}...`);
          return NextResponse.json(
            { error: 'Invalid signature' },
            { status: 401 }
          );
        }
        console.log('[Webhook] Stripe signature verified successfully');
      } else {
        // Try generic HMAC signatures (X-Prpht-Signature, X-Hub-Signature-256)
        const signature = request.headers.get('X-Prpht-Signature') 
          || request.headers.get('X-Hub-Signature-256');
        
        if (signature) {
          const isValid = verifyHmacSignature(rawBody, signature, webhookSecret);
      if (!isValid) {
            console.error('[Webhook] Invalid HMAC signature');
        return NextResponse.json(
          { error: 'Invalid signature' },
          { status: 401 }
        );
          }
          console.log('[Webhook] HMAC signature verified successfully');
        } else {
          // No signature header found but HMAC is required
          console.error('[Webhook] Missing signature header. Available headers:', Array.from(request.headers.keys()).join(', '));
          return NextResponse.json(
            { error: 'Missing signature' },
            { status: 401 }
          );
        }
      }
    }

    // Parse payload
    let payload: unknown = null;
    if (rawBody) {
      try {
        payload = JSON.parse(rawBody);
      } catch {
        // Allow non-JSON payloads
        payload = { raw: rawBody };
      }
    }

    console.log(`[Webhook] Received: path=${webhookPath}, prophecy=${trigger.prophecyId}, env=${trigger.environment.slug}`);

    const runId = randomUUID();
    const triggerMetadata = {
      webhookPath,
      receivedAt: new Date().toISOString(),
      headers: Object.fromEntries(
        Array.from(request.headers.entries()).filter(
          ([key]) => !key.toLowerCase().includes('authorization')
        )
      ),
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
    });

  } catch (error: unknown) {
    console.error('[Webhook] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Webhook processing failed';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

/**
 * GET /api/webhooks/p/[path]
 * Health check and webhook info
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
  const { path: webhookPath } = await params;

    if (!webhookPath) {
      return NextResponse.json(
        { error: 'Webhook path is required' },
        { status: 400 }
      );
    }
    const trigger = await prisma.prophecyTrigger.findUnique({
      where: { webhookPath },
      select: {
        id: true,
        isEnabled: true,
        authType: true,
        lastTriggeredAt: true,
        triggerCount: true,
        prophecy: {
          select: { name: true, status: true },
        },
        environment: {
          select: { name: true, slug: true },
        },
      },
    });

    if (!trigger) {
      return NextResponse.json(
        { error: 'Webhook not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      webhookPath,
      prophecyName: trigger.prophecy.name,
      prophecyStatus: trigger.prophecy.status,
      environment: trigger.environment.name,
      isEnabled: trigger.isEnabled,
      authType: trigger.authType || 'none',
      lastTriggeredAt: trigger.lastTriggeredAt,
      triggerCount: trigger.triggerCount,
      ready: trigger.isEnabled && trigger.prophecy.status === 'active',
    });

  } catch (error: unknown) {
    console.error('[Webhook] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to get webhook info';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

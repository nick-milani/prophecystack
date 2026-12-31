import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { getStripeOAuthUrl } from '@/lib/integrations/stripe';
import crypto from 'crypto';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const searchParams = req.nextUrl.searchParams;
    const workspaceId = searchParams.get('workspace_id');
    const environmentId = searchParams.get('environment_id');

    if (!workspaceId || !environmentId) {
      return NextResponse.json(
        { error: 'workspace_id and environment_id are required' },
        { status: 400 }
      );
    }

    // Verify user has access to workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        userId: session.user.id,
        workspaceId,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Workspace access denied' }, { status: 403 });
    }

    // Verify environment exists
    const environment = await prisma.environment.findFirst({
      where: {
        id: environmentId,
        workspaceId,
      },
    });

    if (!environment) {
      return NextResponse.json({ error: 'Environment not found' }, { status: 404 });
    }

    // Get Stripe client ID
    const stripeClientId = process.env.STRIPE_CLIENT_ID;
    if (!stripeClientId) {
      return NextResponse.json(
        { error: 'Stripe OAuth not configured. STRIPE_CLIENT_ID is missing.' },
        { status: 500 }
      );
    }

    // Generate state token for CSRF protection
    const state = crypto.randomBytes(32).toString('hex');

    // Check for existing in-progress session
    const existingSession = await prisma.integrationSetupSession.findFirst({
      where: {
        workspaceId,
        environmentId,
        provider: 'stripe',
        status: 'in_progress',
      },
    });

    let setupSession;
    if (existingSession) {
      // Update existing session
      setupSession = await prisma.integrationSetupSession.update({
        where: { id: existingSession.id },
        data: {
          status: 'in_progress',
          stepData: {
            state,
            provider: 'stripe',
          },
          expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
        },
      });
    } else {
      // Create new session
      setupSession = await prisma.integrationSetupSession.create({
        data: {
          workspaceId,
          environmentId,
          provider: 'stripe',
          connectionMethod: 'oauth',
          createdByUserId: session.user.id,
          status: 'in_progress',
          stepData: {
            state,
            provider: 'stripe',
          },
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });
    }

    // Build redirect URI
    const redirectUri = `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/api/integrations/oauth/callback/stripe`;

    // Get OAuth URL
    const oauthUrl = getStripeOAuthUrl(stripeClientId, redirectUri, state);

    return NextResponse.json({
      oauthUrl,
      sessionId: setupSession.id,
    });
  } catch (error: any) {
    console.error('Stripe OAuth initiation error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { exchangeStripeCode, testStripeConnection, getStripeAccount } from '@/lib/integrations/stripe';
import { randomUUID } from 'crypto';
// Simple encryption for storing tokens (in production, use a proper vault)
function encryptToken(token: string): string {
  // For now, just base64 encode. In production, use proper encryption.
  return Buffer.from(token).toString('base64');
}

function decryptToken(encrypted: string): string {
  return Buffer.from(encrypted, 'base64').toString();
}

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');

    // Handle OAuth errors
    if (error) {
      console.error('Stripe OAuth error:', error, errorDescription);
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=${encodeURIComponent(errorDescription || error)}`
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=missing_code_or_state`
      );
    }

    // Find setup session by state
    // We need to search through all sessions and check stepData.state
    const allSessions = await prisma.integrationSetupSession.findMany({
      where: {
        status: 'in_progress',
        provider: 'stripe',
      },
      include: {
        workspace: true,
        environment: true,
      },
    });

    const setupSession = allSessions.find(
      (s) => (s.stepData as any)?.state === state
    );

    if (!setupSession) {
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=session_not_found`
      );
    }

    // Check if session expired
    if (setupSession.expiresAt && setupSession.expiresAt < new Date()) {
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=session_expired`
      );
    }

    // Get Stripe credentials
    const stripeClientId = process.env.STRIPE_CLIENT_ID;
    const stripeClientSecret = process.env.STRIPE_CLIENT_SECRET;

    if (!stripeClientId || !stripeClientSecret) {
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=stripe_not_configured`
      );
    }

    // Exchange code for tokens
    const tokenResponse = await exchangeStripeCode(code, stripeClientId, stripeClientSecret);

    // Test the connection
    const connectionTest = await testStripeConnection(tokenResponse.access_token);
    if (!connectionTest) {
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=connection_test_failed`
      );
    }

    // Get Stripe account info
    const accountInfo = await getStripeAccount(tokenResponse.access_token);

    // Find or create integration account
    let integrationAccount = await prisma.integrationAccount.findFirst({
      where: {
        workspaceId: setupSession.workspaceId,
        provider: 'stripe',
        // Match by external account ID if available
      },
    });

    if (!integrationAccount) {
      integrationAccount = await prisma.integrationAccount.create({
        data: {
          workspaceId: setupSession.workspaceId,
          provider: 'stripe',
          displayName: accountInfo.business_profile?.name || 'Stripe Account',
          description: `Stripe account: ${accountInfo.email || accountInfo.id}`,
          connectionMethod: 'oauth',
          oauthMetadata: {
            stripe_user_id: tokenResponse.stripe_user_id,
            scope: tokenResponse.scope,
          },
          isActive: true,
        },
      });
    } else {
      // Update existing account
      await prisma.integrationAccount.update({
        where: { id: integrationAccount.id },
        data: {
          oauthMetadata: {
            stripe_user_id: tokenResponse.stripe_user_id,
            scope: tokenResponse.scope,
          },
          isActive: true,
        },
      });
    }

    // Store credentials for the environment
    // In production, use a proper secrets vault. For now, we'll store encrypted references.
    const credentialsRef = `stripe_${setupSession.workspaceId}_${setupSession.environmentId}_${Date.now()}`;

    await prisma.integrationCredential.upsert({
      where: {
        integrationAccountId_environmentId: {
          integrationAccountId: integrationAccount.id,
          environmentId: setupSession.environmentId,
        },
      },
      update: {
        externalAccountId: tokenResponse.stripe_user_id,
        credentialsRef: encryptToken(tokenResponse.access_token), // In production, store in vault
        oauthRefreshTokenRef: encryptToken(tokenResponse.refresh_token), // In production, store in vault
        connectionMethod: 'oauth',
        status: 'active',
        lastTestResult: 'success',
        lastVerifiedAt: new Date(),
        permissions: {
          scope: tokenResponse.scope,
        },
      },
      create: {
        id: randomUUID(),
        integrationAccountId: integrationAccount.id,
        environmentId: setupSession.environmentId,
        workspaceId: setupSession.workspaceId,
        externalAccountId: tokenResponse.stripe_user_id,
        credentialsRef: encryptToken(tokenResponse.access_token),
        oauthRefreshTokenRef: encryptToken(tokenResponse.refresh_token),
        connectionMethod: 'oauth',
        status: 'active',
        lastTestResult: 'success',
        lastVerifiedAt: new Date(),
        permissions: {
          scope: tokenResponse.scope,
        },
      },
    });

    // Update setup session
    await prisma.integrationSetupSession.update({
      where: { id: setupSession.id },
      data: {
        status: 'completed',
        completedAt: new Date(),
        integrationAccountId: integrationAccount.id,
      },
    });

    // Redirect to integrations page with success
    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?success=stripe_connected`
    );
  } catch (error: any) {
    console.error('Stripe OAuth callback error:', error);
    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/integrations?error=${encodeURIComponent(error.message || 'oauth_failed')}`
    );
  }
}


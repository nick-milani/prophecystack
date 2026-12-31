import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import type { IntegrationMetadata } from '@/lib/types/integration';
import { createSnapshotMetadata } from '@/lib/integrations/metadata-resolver';

/**
 * POST /api/integrations/[id]/sync
 * Sync integration account with latest provider config
 * Merges provider updates while preserving account overrides
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const resolvedParams = await Promise.resolve(params);
  const integrationId = resolvedParams.id;
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get integration and verify access
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspace: {
          memberships: {
            some: {
              userId: session.user.id,
            },
          },
        },
      },
      include: {
        integrationProvider: true,
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    if (!integration.integrationProvider) {
      return NextResponse.json(
        { error: 'No provider linked to this account' },
        { status: 400 }
      );
    }

    const provider = integration.integrationProvider;
    const currentMetadata = (integration.oauthMetadata as IntegrationMetadata) || {};

    // Merge: Provider updates + Account overrides
    // Account overrides take precedence, but we update fields that aren't overridden
    const syncedMetadata: IntegrationMetadata = {
      // Preserve all account-specific customizations first
      ...currentMetadata,
      
      // Update from provider (only if not explicitly set in account)
      oauthConfig: currentMetadata.oauthConfig || (provider.oauthConfig as unknown as IntegrationMetadata['oauthConfig']) || undefined,
      testConfig: currentMetadata.testConfig || (provider.testConfig as unknown as IntegrationMetadata['testConfig']) || undefined,
      baseUrl: currentMetadata.baseUrl || undefined,
      docsUrl: currentMetadata.docsUrl || undefined,
      dashboardUrl: currentMetadata.dashboardUrl || undefined,
      authFields: currentMetadata.authFields || (provider.apiKeyFields as unknown as IntegrationMetadata['authFields']) || undefined,
      capabilities: currentMetadata.capabilities || provider.capabilities || undefined,
      icon: currentMetadata.icon || provider.icon || undefined,
      
      // Update snapshot info
      _snapshot: {
        ...(currentMetadata._snapshot || {}),
        ...createSnapshotMetadata(provider),
        lastSyncedAt: new Date(),
      },
    };

    await prisma.integrationAccount.update({
      where: { id: integrationId },
      data: { 
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        oauthMetadata: syncedMetadata as any as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Integration updated to latest version',
      syncedAt: new Date(),
    });
  } catch (error) {
    console.error('Error syncing integration:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

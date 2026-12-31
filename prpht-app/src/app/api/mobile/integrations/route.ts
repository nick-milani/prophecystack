import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/integrations
 * 
 * Returns user's connected integrations for mobile app.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      include: { workspace: true },
    });

    if (!membership) {
      return NextResponse.json({ integrations: [] });
    }

    // Get integrations with their credentials
    const integrations = await prisma.integrationAccount.findMany({
      where: { workspaceId: membership.workspaceId },
      include: {
        credentials: {
          select: {
            status: true,
            externalAccountId: true,
            lastVerifiedAt: true,
            expiresAt: true,
          },
        },
      },
    });

    // Format for mobile
    const formatted = integrations.map(integration => {
      const activeCredential = integration.credentials.find(c => c.status === 'active');
      
      return {
        id: integration.id,
        provider: integration.provider,
        name: integration.displayName,
        isConnected: !!activeCredential,
        connectedAccount: activeCredential?.externalAccountId || null,
        lastVerified: activeCredential?.lastVerifiedAt || null,
        expiresAt: activeCredential?.expiresAt || null,
        sfSymbol: getProviderSymbol(integration.provider),
      };
    });

    return NextResponse.json({ integrations: formatted });
  } catch (error) {
    console.error('Error fetching integrations:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function getProviderSymbol(provider: string): string {
  const symbols: Record<string, string> = {
    gmail: 'envelope.fill',
    google_calendar: 'calendar',
    google_drive: 'folder.fill',
    google_sheets: 'tablecells',
    slack: 'bubble.left.and.bubble.right.fill',
    github: 'chevron.left.forwardslash.chevron.right',
    twitter: 'bird.fill',
    facebook: 'person.2.fill',
    instagram: 'camera.fill',
    notion: 'doc.text.fill',
    hubspot: 'building.2.fill',
    salesforce: 'cloud.fill',
    microsoft: 'envelope.badge.fill',
    dropbox: 'shippingbox.fill',
    zoom: 'video.fill',
  };
  
  return symbols[provider.toLowerCase()] || 'link';
}


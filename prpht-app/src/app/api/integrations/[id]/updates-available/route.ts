import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { checkForUpdates } from '@/lib/integrations/metadata-resolver';

/**
 * GET /api/integrations/[id]/updates-available
 * Check if provider has updates available for this account
 */
export async function GET(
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
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Check for updates
    const updateInfo = await checkForUpdates(integration);

    return NextResponse.json(updateInfo);
  } catch (error) {
    console.error('Error checking for updates:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

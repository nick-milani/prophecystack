import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const activateShareSchema = z.object({
  shareId: z.string(),
});

/**
 * POST /api/mobile/share/activate
 * 
 * Records that a user has started setting up a shared prophecy.
 * This is called when user begins the creation flow from a share.
 * The actual prophecy creation happens through the normal creation endpoints.
 * 
 * This endpoint:
 * 1. Increments the share's activation count (for viral metrics)
 * 2. Sends a push notification to the original sharer
 * 3. Returns the template ID so the client can start the creation flow
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { shareId } = activateShareSchema.parse(body);

    // Find share
    const baseUrl = process.env.NEXTAUTH_URL || 'https://prophecystack.ai';
    const shareUrl = `${baseUrl}/p/${shareId}`;

    const share = await prisma.prophecyShare.findUnique({
      where: { shareUrl },
      include: {
        prophecy: {
          select: {
            id: true,
            name: true,
            description: true,
            settings: true,
          },
        },
      },
    });

    if (!share) {
      return NextResponse.json({ error: 'Share not found' }, { status: 404 });
    }

    if (share.expiresAt && share.expiresAt < new Date()) {
      return NextResponse.json({ error: 'Share has expired' }, { status: 410 });
    }

    // Increment activation count
    await prisma.prophecyShare.update({
      where: { id: share.id },
      data: { activationCount: { increment: 1 } },
    });

    // Send push notification to original sharer
    try {
      const { sendPushToUser, shareReceivedNotification } = await import('@/lib/push/apns');
      
      const activatingUser = await prisma.user.findUnique({
        where: { id: auth.userId },
        select: { email: true },
      });
      
      await sendPushToUser(
        share.sharedByUserId,
        shareReceivedNotification(
          activatingUser?.email?.split('@')[0] || 'Someone',
          share.prophecy.name,
          shareId
        )
      );
    } catch {
      // Non-fatal - don't fail if push notification fails
    }

    // Return info for client to start creation flow
    const settings = (share.prophecy.settings || {}) as Record<string, unknown>;
    
    return NextResponse.json({
      templateId: share.templateId || settings.templateId || null,
      prophecyName: share.prophecy.name,
      prophecyDescription: share.prophecy.description,
      message: '🎉 Let\'s set up your version!',
    });
  } catch (error) {
    console.error('Error activating share:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}


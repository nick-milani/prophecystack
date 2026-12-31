import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const sendMessageSchema = z.object({
  // E2E encrypted content - object with recipientUserId -> encryptedBase64
  encryptedContent: z.record(z.string(), z.string()),
  messageType: z.enum(['text', 'prophecy_share', 'image']).default('text'),
  // For prophecy shares
  prophecyShareId: z.string().optional(),
  prophecyShareData: z.object({
    prophecyId: z.string(),
    name: z.string(),
    description: z.string().optional(),
    icon: z.string().optional(),
    templateId: z.string().optional(),
    sourceIntegrationId: z.string().optional(),
    primaryDestinationId: z.string().optional(),
    notificationDestinationId: z.string().optional(),
  }).optional(),
});

/**
 * POST /api/mobile/conversations/:id/messages
 * Send an E2E encrypted message
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: conversationId } = await params;
    const body = await req.json();
    const parsed = sendMessageSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.issues }, { status: 400 });
    }

    const { encryptedContent, messageType, prophecyShareId, prophecyShareData } = parsed.data;

    // Verify user is a participant
    const participant = await prisma.dMParticipant.findUnique({
      where: {
        conversationId_userId: {
          conversationId,
          userId: auth.userId,
        },
      },
    });

    if (!participant) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    // Get all other participants to check for blocks
    const allParticipants = await prisma.dMParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    const otherParticipantIds = allParticipants
      .map(p => p.userId)
      .filter(id => id !== auth.userId);

    // Check if any participant has blocked the sender
    const blocks = await prisma.userBlock.findMany({
      where: {
        blockerId: { in: otherParticipantIds },
        blockedId: auth.userId,
      },
    });

    if (blocks.length > 0) {
      return NextResponse.json({ 
        error: 'Unable to send message to one or more participants' 
      }, { status: 403 });
    }

    // For prophecy shares, verify the prophecy exists and user has access
    // Also enrich share data with templateId and integrations from prophecy
    // Only allow sharing if prophecy has been successfully executed at least once since last edit
    let enrichedShareData = prophecyShareData;
    if (messageType === 'prophecy_share' && prophecyShareData?.prophecyId) {
      const prophecy = await prisma.prophecy.findFirst({
        where: {
          id: prophecyShareData.prophecyId,
          createdByUserId: auth.userId,
          deletedAt: null,
        },
        select: {
          id: true,
          settings: true,
          updatedAt: true,
          sourceIntegrationId: true,
          primaryDestinationId: true,
          notificationDestinationId: true,
        },
      });

      if (!prophecy) {
        return NextResponse.json({ error: 'Prophecy not found or access denied' }, { status: 404 });
      }

      // Check if prophecy has been successfully executed at least once since last edit
      const successfulRunSinceEdit = await prisma.prophecyRun.findFirst({
        where: {
          prophecyId: prophecy.id,
          status: 'success',
          isTestRun: false,
          completedAt: {
            gte: prophecy.updatedAt,
          },
        },
        select: {
          id: true,
        },
      });

      if (!successfulRunSinceEdit) {
        return NextResponse.json({ 
          error: 'Prophecy must be successfully executed at least once since the last edit before it can be shared' 
        }, { status: 400 });
      }

      // Extract templateId from settings if not already provided
      if (enrichedShareData && !enrichedShareData.templateId && prophecy.settings) {
        const settings = prophecy.settings as { templateId?: string };
        if (settings.templateId) {
          enrichedShareData = {
            ...enrichedShareData,
            templateId: settings.templateId,
          };
        }
      }

      // Include integration IDs in share data
      if (enrichedShareData) {
        enrichedShareData = {
          ...enrichedShareData,
          sourceIntegrationId: prophecy.sourceIntegrationId || undefined,
          primaryDestinationId: prophecy.primaryDestinationId || undefined,
          notificationDestinationId: prophecy.notificationDestinationId || undefined,
        };
      }
    }

    // Create the message
    const message = await prisma.dMMessage.create({
      data: {
        conversationId,
        senderId: auth.userId,
        encryptedContent,
        messageType,
        prophecyShareId,
        prophecyShareData: enrichedShareData || undefined,
      },
      include: {
        sender: {
          select: {
            id: true,
            displayName: true,
            profileSlug: true,
            profilePictureUrl: true,
          },
        },
      },
    });

    // Update conversation's lastMessageAt
    await prisma.dMConversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });

    // Update sender's lastReadAt
    await prisma.dMParticipant.update({
      where: {
        conversationId_userId: {
          conversationId,
          userId: auth.userId,
        },
      },
      data: { lastReadAt: new Date() },
    });

    // Create notifications for other participants
    const senderName = message.sender.displayName || message.sender.profileSlug || 'Someone';
    for (const recipientId of otherParticipantIds) {
      await prisma.notification.create({
        data: {
          userId: recipientId,
          type: 'social',
          title: 'New Message',
          message: messageType === 'prophecy_share' 
            ? `${senderName} shared a prophecy with you`
            : `${senderName} sent you a message`,
          data: {
            notificationType: 'new_message',
            conversationId,
            senderId: auth.userId,
            senderName,
            messageType,
          },
          isRead: false,
        },
      });
    }

    return NextResponse.json({
      message: {
        id: message.id,
        type: message.messageType,
        encryptedContent: message.encryptedContent,
        prophecyShare: message.prophecyShareData,
        sender: {
          id: message.sender.id,
          displayName: message.sender.displayName,
          profileSlug: message.sender.profileSlug,
          profilePictureUrl: message.sender.profilePictureUrl,
        },
        isFromMe: true,
        createdAt: message.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error sending message:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

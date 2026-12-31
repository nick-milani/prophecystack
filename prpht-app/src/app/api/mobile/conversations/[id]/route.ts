import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/conversations/:id
 * Get conversation details with messages
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: conversationId } = await params;
    const { searchParams } = new URL(req.url);
    const cursor = searchParams.get('cursor');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100);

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

    // Get conversation with participants
    const conversation = await prisma.dMConversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                profileSlug: true,
                profilePictureUrl: true,
              },
            },
          },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    // Get messages (paginated)
    const messages = await prisma.dMMessage.findMany({
      where: {
        conversationId,
        isDeleted: false,
        ...(cursor ? { createdAt: { lt: new Date(cursor) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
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

    const hasMore = messages.length > limit;
    const returnedMessages = hasMore ? messages.slice(0, -1) : messages;
    const nextCursor = hasMore && returnedMessages.length > 0
      ? returnedMessages[returnedMessages.length - 1].createdAt.toISOString()
      : null;

    // Update last read timestamp
    await prisma.dMParticipant.update({
      where: {
        conversationId_userId: {
          conversationId,
          userId: auth.userId,
        },
      },
      data: { lastReadAt: new Date() },
    });

    // Get encryption keys for all participants (for E2E encryption)
    const participantIds = conversation.participants.map(p => p.userId);
    const encryptionKeys = await prisma.userEncryptionKey.findMany({
      where: { userId: { in: participantIds } },
    });

    const keyMap = Object.fromEntries(
      encryptionKeys.map(k => [k.userId, k.publicKey])
    );

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        isGroup: conversation.isGroup,
        title: conversation.title,
        participants: conversation.participants.map(p => ({
          id: p.user.id,
          displayName: p.user.displayName,
          profileSlug: p.user.profileSlug,
          profilePictureUrl: p.user.profilePictureUrl,
          isAdmin: p.isAdmin,
          publicKey: keyMap[p.userId] || null,
        })),
        createdAt: conversation.createdAt.toISOString(),
      },
      messages: returnedMessages.reverse().map(msg => ({
        id: msg.id,
        type: msg.messageType,
        encryptedContent: msg.encryptedContent,
        prophecyShare: msg.prophecyShareData,
        sender: {
          id: msg.sender.id,
          displayName: msg.sender.displayName,
          profileSlug: msg.sender.profileSlug,
          profilePictureUrl: msg.sender.profilePictureUrl,
        },
        isFromMe: msg.senderId === auth.userId,
        createdAt: msg.createdAt.toISOString(),
      })),
      nextCursor,
      hasMore,
    });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

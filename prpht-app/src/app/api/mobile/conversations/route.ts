import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const createConversationSchema = z.object({
  participantIds: z.array(z.string()).min(1), // User IDs to start conversation with
  title: z.string().optional(), // For group chats
});

/**
 * GET /api/mobile/conversations
 * List all conversations for the current user
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Get all conversations the user is part of
    const participants = await prisma.dMParticipant.findMany({
      where: { userId: auth.userId },
      include: {
        conversation: {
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
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: {
                id: true,
                messageType: true,
                prophecyShareData: true,
                createdAt: true,
                senderId: true,
                isDeleted: true,
              },
            },
          },
        },
      },
      orderBy: {
        conversation: { lastMessageAt: 'desc' },
      },
    });

    const conversations = participants.map(p => {
      const conv = p.conversation;
      const otherParticipants = conv.participants.filter(
        part => part.userId !== auth.userId
      );
      const lastMessage = conv.messages[0];
      
      // Calculate unread count
      const unreadCount = lastMessage && p.lastReadAt
        ? (new Date(lastMessage.createdAt) > new Date(p.lastReadAt) ? 1 : 0)
        : (lastMessage ? 1 : 0);

      return {
        id: conv.id,
        isGroup: conv.isGroup,
        title: conv.title,
        participants: otherParticipants.map(part => ({
          id: part.user.id,
          displayName: part.user.displayName,
          profileSlug: part.user.profileSlug,
          profilePictureUrl: part.user.profilePictureUrl,
        })),
        lastMessage: lastMessage ? {
          id: lastMessage.id,
          type: lastMessage.messageType,
          prophecyShare: lastMessage.prophecyShareData,
          createdAt: lastMessage.createdAt.toISOString(),
          isFromMe: lastMessage.senderId === auth.userId,
          isDeleted: lastMessage.isDeleted,
        } : null,
        lastMessageAt: conv.lastMessageAt?.toISOString() || null,
        unreadCount,
        isMuted: p.isMuted,
      };
    });

    // Sort by lastMessageAt, most recent first
    conversations.sort((a, b) => {
      if (!a.lastMessageAt) return 1;
      if (!b.lastMessageAt) return -1;
      return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
    });

    return NextResponse.json({ conversations });
  } catch (error) {
    console.error('Error fetching conversations:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/mobile/conversations
 * Create a new conversation
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = createConversationSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.issues }, { status: 400 });
    }

    const { participantIds, title } = parsed.data;

    // Check if any participant has blocked the current user
    const blocks = await prisma.userBlock.findMany({
      where: {
        blockerId: { in: participantIds },
        blockedId: auth.userId,
      },
    });
    
    if (blocks.length > 0) {
      return NextResponse.json({ 
        error: 'Unable to start conversation with one or more users' 
      }, { status: 403 });
    }

    // Check message preferences of other participants
    const otherParticipants = participantIds.filter(id => id !== auth.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: otherParticipants } },
      select: { id: true, messagePreference: true },
    });

    // Check if current user follows these users (for "following_only" preference)
    const followRelations = await prisma.userFollow.findMany({
      where: {
        followerId: { in: otherParticipants },
        followingId: auth.userId,
        status: 'approved',
      },
    });
    const usersFollowingMe = new Set(followRelations.map(f => f.followerId));

    for (const user of users) {
      if (user.messagePreference === 'none') {
        return NextResponse.json({ 
          error: 'This user is not accepting messages' 
        }, { status: 403 });
      }
      if (user.messagePreference === 'following_only' && !usersFollowingMe.has(user.id)) {
        return NextResponse.json({ 
          error: 'This user only accepts messages from people they follow' 
        }, { status: 403 });
      }
    }

    // Can't create conversation with yourself only
    if (participantIds.length === 1 && participantIds[0] === auth.userId) {
      return NextResponse.json({ error: 'Cannot create conversation with only yourself' }, { status: 400 });
    }

    // Ensure all participant IDs include current user
    const allParticipantIds = Array.from(new Set([auth.userId, ...participantIds]));

    // Verify all participants exist
    const verifiedUsers = await prisma.user.findMany({
      where: { id: { in: allParticipantIds } },
      select: { id: true },
    });

    if (verifiedUsers.length !== allParticipantIds.length) {
      return NextResponse.json({ error: 'One or more users not found' }, { status: 400 });
    }

    // For 1:1 conversations, check if one already exists
    if (allParticipantIds.length === 2) {
      const otherUserId = allParticipantIds.find(id => id !== auth.userId)!;
      
      // Find existing 1:1 conversation
      const existingConversation = await prisma.dMConversation.findFirst({
        where: {
          isGroup: false,
          participants: {
            every: {
              userId: { in: [auth.userId, otherUserId] },
            },
          },
        },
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

      // Verify it's exactly these 2 users
      if (existingConversation && existingConversation.participants.length === 2) {
        const participantUserIds = existingConversation.participants.map(p => p.userId);
        if (participantUserIds.includes(auth.userId) && participantUserIds.includes(otherUserId)) {
          return NextResponse.json({
            conversation: {
              id: existingConversation.id,
              isGroup: existingConversation.isGroup,
              title: existingConversation.title,
              participants: existingConversation.participants
                .filter(p => p.userId !== auth.userId)
                .map(p => ({
                  id: p.user.id,
                  displayName: p.user.displayName,
                  profileSlug: p.user.profileSlug,
                  profilePictureUrl: p.user.profilePictureUrl,
                })),
              createdAt: existingConversation.createdAt.toISOString(),
            },
            isNew: false,
          });
        }
      }
    }

    // Create new conversation
    const isGroup = allParticipantIds.length > 2;
    
    const conversation = await prisma.dMConversation.create({
      data: {
        isGroup,
        title: isGroup ? title : null,
        participants: {
          create: allParticipantIds.map(userId => ({
            userId,
            isAdmin: userId === auth.userId, // Creator is admin
          })),
        },
      },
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

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        isGroup: conversation.isGroup,
        title: conversation.title,
        participants: conversation.participants
          .filter(p => p.userId !== auth.userId)
          .map(p => ({
            id: p.user.id,
            displayName: p.user.displayName,
            profileSlug: p.user.profileSlug,
            profilePictureUrl: p.user.profilePictureUrl,
          })),
        createdAt: conversation.createdAt.toISOString(),
      },
      isNew: true,
    });
  } catch (error) {
    console.error('Error creating conversation:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * DELETE /api/mobile/conversations/:id/messages/:messageId
 * Delete a message (soft delete - marks as deleted)
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; messageId: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: conversationId, messageId } = await params;

    // Verify user is a participant in the conversation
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

    // Get the message and verify it exists and belongs to the user
    const message = await prisma.dMMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
        senderId: auth.userId, // Only allow deleting own messages
        isDeleted: false, // Don't allow deleting already deleted messages
      },
    });

    if (!message) {
      return NextResponse.json({ 
        error: 'Message not found or you do not have permission to delete it' 
      }, { status: 404 });
    }

    // Soft delete the message
    await prisma.dMMessage.update({
      where: { id: messageId },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    return NextResponse.json({ 
      success: true,
      message: 'Message deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting message:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

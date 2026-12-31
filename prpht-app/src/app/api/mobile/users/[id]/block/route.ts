import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * POST /api/mobile/users/:id/block
 * Block a user from sending you messages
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

    const { id: targetUserId } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = body.reason as string | undefined;

    // Can't block yourself
    if (auth.userId === targetUserId) {
      return NextResponse.json({ error: 'Cannot block yourself' }, { status: 400 });
    }

    // Check if target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check if already blocked
    const existingBlock = await prisma.userBlock.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId: auth.userId,
          blockedId: targetUserId,
        },
      },
    });

    if (existingBlock) {
      return NextResponse.json({ error: 'User already blocked' }, { status: 400 });
    }

    // Create block
    await prisma.userBlock.create({
      data: {
        blockerId: auth.userId,
        blockedId: targetUserId,
        reason,
      },
    });

    return NextResponse.json({
      success: true,
      blocked: true,
    });
  } catch (error) {
    console.error('Error blocking user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/mobile/users/:id/block
 * Unblock a user
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: targetUserId } = await params;

    // Check if blocked
    const existingBlock = await prisma.userBlock.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId: auth.userId,
          blockedId: targetUserId,
        },
      },
    });

    if (!existingBlock) {
      return NextResponse.json({ error: 'User not blocked' }, { status: 400 });
    }

    // Delete block
    await prisma.userBlock.delete({
      where: { id: existingBlock.id },
    });

    return NextResponse.json({
      success: true,
      blocked: false,
    });
  } catch (error) {
    console.error('Error unblocking user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/mobile/users/:id/block
 * Check if user is blocked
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

    const { id: targetUserId } = await params;

    const block = await prisma.userBlock.findUnique({
      where: {
        blockerId_blockedId: {
          blockerId: auth.userId,
          blockedId: targetUserId,
        },
      },
    });

    return NextResponse.json({
      blocked: !!block,
    });
  } catch (error) {
    console.error('Error checking block status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

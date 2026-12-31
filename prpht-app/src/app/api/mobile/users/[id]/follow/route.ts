import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * POST /api/mobile/users/:id/follow
 * Follow a user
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

    // Can't follow yourself
    if (auth.userId === targetUserId) {
      return NextResponse.json({ error: 'Cannot follow yourself' }, { status: 400 });
    }

    // Check if target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, displayName: true, profileSlug: true, profileVisibility: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check if already following
    const existingFollow = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: auth.userId,
          followingId: targetUserId,
        },
      },
    });

    if (existingFollow) {
      return NextResponse.json({ error: 'Already following this user' }, { status: 400 });
    }

    // Determine status based on target user's profile visibility
    // For private profiles, follow requests would be pending (future feature)
    const status = 'approved';

    // Create follow relationship
    const follow = await prisma.userFollow.create({
      data: {
        followerId: auth.userId,
        followingId: targetUserId,
        status,
      },
    });

    // Get follower's info for notification
    const follower = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { displayName: true, profileSlug: true },
    });

    // Update follower/following counts
    await prisma.$transaction([
      prisma.user.update({
        where: { id: auth.userId },
        data: { followingCount: { increment: 1 } },
      }),
      prisma.user.update({
        where: { id: targetUserId },
        data: { followersCount: { increment: 1 } },
      }),
    ]);

    // Create notification for the followed user
    await prisma.notification.create({
      data: {
        userId: targetUserId,
        type: 'social',
        title: 'New Follower',
        message: `${follower?.displayName || follower?.profileSlug || 'Someone'} started following you`,
        data: {
          notificationType: 'new_follower',
          followerId: auth.userId,
          followerName: follower?.displayName || follower?.profileSlug,
        },
        isRead: false,
      },
    });

    return NextResponse.json({
      success: true,
      following: true,
      status: follow.status,
      user: {
        id: targetUser.id,
        displayName: targetUser.displayName,
        profileSlug: targetUser.profileSlug,
      },
    });
  } catch (error) {
    console.error('Error following user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/mobile/users/:id/follow
 * Unfollow a user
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

    // Check if following
    const existingFollow = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: auth.userId,
          followingId: targetUserId,
        },
      },
    });

    if (!existingFollow) {
      return NextResponse.json({ error: 'Not following this user' }, { status: 400 });
    }

    // Delete follow relationship
    await prisma.userFollow.delete({
      where: { id: existingFollow.id },
    });

    // Update follower/following counts
    await prisma.$transaction([
      prisma.user.update({
        where: { id: auth.userId },
        data: { followingCount: { decrement: 1 } },
      }),
      prisma.user.update({
        where: { id: targetUserId },
        data: { followersCount: { decrement: 1 } },
      }),
    ]);

    return NextResponse.json({
      success: true,
      following: false,
    });
  } catch (error) {
    console.error('Error unfollowing user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/mobile/users/:id/follow
 * Check if current user follows target user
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

    const follow = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: auth.userId,
          followingId: targetUserId,
        },
      },
    });

    return NextResponse.json({
      following: !!follow,
      status: follow?.status || null,
    });
  } catch (error) {
    console.error('Error checking follow status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

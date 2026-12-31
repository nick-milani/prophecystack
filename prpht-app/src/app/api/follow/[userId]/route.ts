/**
 * POST /api/follow/:userId - Follow a user
 * DELETE /api/follow/:userId - Unfollow a user
 * PATCH /api/follow/:userId - Approve/reject follow request (for private profiles)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const approveSchema = z.object({
  action: z.enum(['approve', 'reject', 'block']),
});

// Follow a user
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userId: targetUserId } = await params;
    const currentUserId = session.user.id;

    // Can't follow yourself
    if (targetUserId === currentUserId) {
      return NextResponse.json({ error: "Can't follow yourself" }, { status: 400 });
    }

    // Check if target user exists and is followable
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId, deletedAt: null },
      select: { 
        id: true, 
        profileVisibility: true,
        displayName: true,
        profileSlug: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Hidden profiles can't be followed
    if (targetUser.profileVisibility === 'hidden') {
      return NextResponse.json({ error: 'This user cannot be followed' }, { status: 403 });
    }

    // Check if already following
    const existingFollow = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: currentUserId,
          followingId: targetUserId,
        },
      },
    });

    if (existingFollow) {
      if (existingFollow.status === 'blocked') {
        return NextResponse.json({ error: 'You are blocked from following this user' }, { status: 403 });
      }
      return NextResponse.json({ 
        message: 'Already following',
        status: existingFollow.status,
      });
    }

    // Determine initial status based on target profile visibility
    const status = targetUser.profileVisibility === 'private' ? 'pending' : 'approved';

    // Create follow relationship
    const follow = await prisma.userFollow.create({
      data: {
        followerId: currentUserId,
        followingId: targetUserId,
        status,
      },
    });

    // Update follower counts if immediately approved
    if (status === 'approved') {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: currentUserId },
          data: { followingCount: { increment: 1 } },
        }),
        prisma.user.update({
          where: { id: targetUserId },
          data: { followersCount: { increment: 1 } },
        }),
      ]);
    }

    return NextResponse.json({
      message: status === 'pending' ? 'Follow request sent' : 'Now following',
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

// Unfollow a user
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userId: targetUserId } = await params;
    const currentUserId = session.user.id;

    // Check if following exists
    const existingFollow = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: currentUserId,
          followingId: targetUserId,
        },
      },
    });

    if (!existingFollow) {
      return NextResponse.json({ error: 'Not following this user' }, { status: 404 });
    }

    const wasApproved = existingFollow.status === 'approved';

    // Delete follow relationship
    await prisma.userFollow.delete({
      where: {
        followerId_followingId: {
          followerId: currentUserId,
          followingId: targetUserId,
        },
      },
    });

    // Update follower counts if was approved
    if (wasApproved) {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: currentUserId },
          data: { followingCount: { decrement: 1 } },
        }),
        prisma.user.update({
          where: { id: targetUserId },
          data: { followersCount: { decrement: 1 } },
        }),
      ]);
    }

    return NextResponse.json({ message: 'Unfollowed successfully' });
  } catch (error) {
    console.error('Error unfollowing user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Approve/reject/block follow request
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userId: followerUserId } = await params;
    const currentUserId = session.user.id;

    const body = await req.json();
    const { action } = approveSchema.parse(body);

    // Find the follow request where current user is being followed
    const followRequest = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: followerUserId,
          followingId: currentUserId,
        },
      },
    });

    if (!followRequest) {
      return NextResponse.json({ error: 'Follow request not found' }, { status: 404 });
    }

    if (action === 'reject') {
      // Delete the follow request
      await prisma.userFollow.delete({
        where: {
          followerId_followingId: {
            followerId: followerUserId,
            followingId: currentUserId,
          },
        },
      });
      return NextResponse.json({ message: 'Follow request rejected' });
    }

    const newStatus = action === 'approve' ? 'approved' : 'blocked';

    // Update follow status
    await prisma.userFollow.update({
      where: {
        followerId_followingId: {
          followerId: followerUserId,
          followingId: currentUserId,
        },
      },
      data: { status: newStatus },
    });

    // Update follower counts if approving
    if (action === 'approve' && followRequest.status !== 'approved') {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: followerUserId },
          data: { followingCount: { increment: 1 } },
        }),
        prisma.user.update({
          where: { id: currentUserId },
          data: { followersCount: { increment: 1 } },
        }),
      ]);
    }

    return NextResponse.json({ 
      message: action === 'approve' ? 'Follow request approved' : 'User blocked',
      status: newStatus,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error handling follow request:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

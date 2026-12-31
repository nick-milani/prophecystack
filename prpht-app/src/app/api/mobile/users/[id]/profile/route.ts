import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/mobile/users/:id/profile
 * Get a user's public profile
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: userId } = await params;

    // Get the user
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        displayName: true,
        profileSlug: true,
        profilePictureUrl: true,
        bio: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Get follower/following counts
    const [followersCount, followingCount] = await Promise.all([
      prisma.userFollow.count({
        where: {
          followingId: userId,
          status: 'approved',
        },
      }),
      prisma.userFollow.count({
        where: {
          followerId: userId,
          status: 'approved',
        },
      }),
    ]);

    // Get public prophecy count
    const publicProphecyCount = await prisma.prophecy.count({
      where: {
        createdByUserId: userId,
        visibility: 'public',
        deletedAt: null,
      },
    });

    // Check if current user is following this user
    const followRelation = await prisma.userFollow.findUnique({
      where: {
        followerId_followingId: {
          followerId: auth.userId,
          followingId: userId,
        },
      },
    });

    return NextResponse.json({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      profileSlug: user.profileSlug,
      profilePictureUrl: user.profilePictureUrl,
      bio: user.bio,
      followersCount,
      followingCount,
      publicProphecyCount,
      isFollowing: followRelation?.status === 'approved',
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

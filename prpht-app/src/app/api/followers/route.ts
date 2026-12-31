/**
 * GET /api/followers
 * Get list of users following the current user
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || 'approved'; // pending, approved, blocked
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = (page - 1) * limit;

    const [followers, total] = await Promise.all([
      prisma.userFollow.findMany({
        where: {
          followingId: session.user.id,
          status,
        },
        include: {
          follower: {
            select: {
              id: true,
              profileSlug: true,
              displayName: true,
              bio: true,
              profilePictureUrl: true,
              profileVisibility: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      prisma.userFollow.count({
        where: {
          followingId: session.user.id,
          status,
        },
      }),
    ]);

    // Check if current user follows back each follower
    const followerIds = followers.map(f => f.followerId);
    const followingBack = await prisma.userFollow.findMany({
      where: {
        followerId: session.user.id,
        followingId: { in: followerIds },
        status: 'approved',
      },
      select: { followingId: true },
    });
    const followingBackIds = new Set(followingBack.map(f => f.followingId));

    return NextResponse.json({
      followers: followers.map(f => ({
        ...f.follower,
        followedAt: f.createdAt,
        isFollowingBack: followingBackIds.has(f.followerId),
      })),
      total,
      page,
      limit,
      hasMore: offset + followers.length < total,
    });
  } catch (error) {
    console.error('Error fetching followers:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/discover/users
 * Search and discover public user profiles
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    const currentUserId = session?.user?.id;

    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');
    const sortBy = searchParams.get('sort') || 'followers'; // followers, prophecies, recent
    const offset = (page - 1) * limit;

    // Build where clause - only public profiles are searchable
    const whereClause: Record<string, unknown> = {
      profileVisibility: 'public',
      deletedAt: null,
    };

    // Add search filter if query provided
    if (query) {
      whereClause.OR = [
        { profileSlug: { contains: query, mode: 'insensitive' } },
        { displayName: { contains: query, mode: 'insensitive' } },
        { bio: { contains: query, mode: 'insensitive' } },
      ];
    }

    // Build order by clause
    let orderBy: Record<string, string> = { followersCount: 'desc' };
    if (sortBy === 'prophecies') {
      orderBy = { publicProphecyCount: 'desc' };
    } else if (sortBy === 'recent') {
      orderBy = { createdAt: 'desc' };
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where: whereClause,
        select: {
          id: true,
          profileSlug: true,
          displayName: true,
          bio: true,
          profilePictureUrl: true,
          followersCount: true,
          followingCount: true,
          publicProphecyCount: true,
          createdAt: true,
        },
        orderBy,
        skip: offset,
        take: limit,
      }),
      prisma.user.count({ where: whereClause }),
    ]);

    // Get follow status for each user if logged in
    let followStatuses: Record<string, string> = {};
    if (currentUserId) {
      const userIds = users.map(u => u.id);
      const follows = await prisma.userFollow.findMany({
        where: {
          followerId: currentUserId,
          followingId: { in: userIds },
        },
        select: { followingId: true, status: true },
      });
      followStatuses = follows.reduce((acc, f) => {
        acc[f.followingId] = f.status;
        return acc;
      }, {} as Record<string, string>);
    }

    return NextResponse.json({
      users: users.map(u => ({
        ...u,
        isOwnProfile: u.id === currentUserId,
        isFollowing: followStatuses[u.id] === 'approved',
        followStatus: followStatuses[u.id] || null,
      })),
      total,
      page,
      limit,
      hasMore: offset + users.length < total,
    });
  } catch (error) {
    console.error('Error discovering users:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

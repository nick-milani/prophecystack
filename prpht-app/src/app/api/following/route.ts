/**
 * GET /api/following
 * Get list of users the current user is following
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
    const status = searchParams.get('status') || 'approved'; // pending, approved
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = (page - 1) * limit;

    const [following, total] = await Promise.all([
      prisma.userFollow.findMany({
        where: {
          followerId: session.user.id,
          status,
        },
        include: {
          following: {
            select: {
              id: true,
              profileSlug: true,
              displayName: true,
              bio: true,
              profilePictureUrl: true,
              profileVisibility: true,
              publicProphecyCount: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      prisma.userFollow.count({
        where: {
          followerId: session.user.id,
          status,
        },
      }),
    ]);

    return NextResponse.json({
      following: following.map(f => ({
        ...f.following,
        followedAt: f.createdAt,
        followStatus: f.status,
      })),
      total,
      page,
      limit,
      hasMore: offset + following.length < total,
    });
  } catch (error) {
    console.error('Error fetching following:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

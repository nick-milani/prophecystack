/**
 * GET /api/feed
 * Get prophecies from users you follow (social feed)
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
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');
    const offset = (page - 1) * limit;

    // Get IDs of users we're following
    const following = await prisma.userFollow.findMany({
      where: {
        followerId: session.user.id,
        status: 'approved',
      },
      select: { followingId: true },
    });

    const followingIds = following.map(f => f.followingId);

    if (followingIds.length === 0) {
      return NextResponse.json({
        prophecies: [],
        total: 0,
        page,
        limit,
        hasMore: false,
        message: 'Follow some users to see their prophecies here!',
      });
    }

    // Get public/shareable prophecies from followed users
    const [prophecies, total] = await Promise.all([
      prisma.prophecy.findMany({
        where: {
          createdByUserId: { in: followingIds },
          visibility: { in: ['public', 'shareable'] },
          deletedAt: null,
          status: { in: ['active', 'paused'] }, // Only show active prophecies
        },
        include: {
          createdBy: {
            select: {
              id: true,
              profileSlug: true,
              displayName: true,
              profilePictureUrl: true,
            },
          },
          runs: {
            where: { status: 'success' },
            orderBy: { completedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              completedAt: true,
            },
          },
          _count: {
            select: {
              runs: true,
              shares: true,
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      prisma.prophecy.count({
        where: {
          createdByUserId: { in: followingIds },
          visibility: { in: ['public', 'shareable'] },
          deletedAt: null,
          status: { in: ['active', 'paused'] },
        },
      }),
    ]);

    // Extract icon from settings
    const formattedProphecies = prophecies.map(p => {
      const settings = p.settings as Record<string, unknown> | null;
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        icon: settings?.icon as string || '🔮',
        status: p.status,
        visibility: p.visibility,
        isReshareable: p.isReshareable,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        lastRun: p.runs[0] || null,
        runCount: p._count.runs,
        shareCount: p._count.shares,
        creator: p.createdBy,
      };
    });

    return NextResponse.json({
      prophecies: formattedProphecies,
      total,
      page,
      limit,
      hasMore: offset + prophecies.length < total,
    });
  } catch (error) {
    console.error('Error fetching feed:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

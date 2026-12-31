import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/feed
 * Get activity feed from users the current user follows
 * Shows prophecy additions/removals/updates sorted chronologically
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const cursor = searchParams.get('cursor');
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50);

    // Get list of users we're following
    const following = await prisma.userFollow.findMany({
      where: {
        followerId: auth.userId,
        status: 'approved',
      },
      select: { followingId: true },
    });

    const followingIds = following.map(f => f.followingId);

    if (followingIds.length === 0) {
      return NextResponse.json({
        events: [],
        nextCursor: null,
        hasMore: false,
        followingCount: 0,
      });
    }

    // Get activity events from followed users
    const events = await prisma.activityFeedEvent.findMany({
      where: {
        userId: { in: followingIds },
        ...(cursor ? { createdAt: { lt: new Date(cursor) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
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
    });

    const hasMore = events.length > limit;
    const returnedEvents = hasMore ? events.slice(0, -1) : events;
    const nextCursor = hasMore && returnedEvents.length > 0
      ? returnedEvents[returnedEvents.length - 1].createdAt.toISOString()
      : null;

    return NextResponse.json({
      events: returnedEvents.map(event => ({
        id: event.id,
        type: event.eventType,
        createdAt: event.createdAt.toISOString(),
        user: {
          id: event.user.id,
          displayName: event.user.displayName,
          profileSlug: event.user.profileSlug,
          profilePictureUrl: event.user.profilePictureUrl,
        },
        prophecy: event.prophecyId ? {
          id: event.prophecyId,
          name: event.prophecyName,
          icon: event.prophecyIcon,
        } : null,
        metadata: event.metadata,
      })),
      nextCursor,
      hasMore,
      followingCount: followingIds.length,
    });
  } catch (error) {
    console.error('Error fetching feed:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

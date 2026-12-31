import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/users/popular
 * 
 * Returns popular users (public profiles with followers)
 * Used to show suggestions before user starts searching
 * 
 * Query params:
 * - limit: Max results (default 20, max 50)
 * - cursor: Pagination cursor (user ID to start after)
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const searchParams = req.nextUrl.searchParams;
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50);
    const cursor = searchParams.get('cursor');

    console.log('[Popular Users] Request from user:', auth.userId, 'Limit:', limit);

    // Get users who are blocked by or have blocked the current user
    const blockedRelations = await prisma.userBlock.findMany({
      where: {
        OR: [
          { blockerId: auth.userId },
          { blockedId: auth.userId },
        ],
      },
      select: {
        blockerId: true,
        blockedId: true,
      },
    });

    const blockedUserIds = new Set<string>();
    blockedRelations.forEach(relation => {
      blockedUserIds.add(relation.blockerId);
      blockedUserIds.add(relation.blockedId);
    });
    blockedUserIds.delete(auth.userId); // Don't block self

    // Build cursor condition if provided
    const cursorCondition = cursor ? {
      id: { lt: cursor },
    } : {};

    // Get popular users with public profiles
    const users = await prisma.user.findMany({
      where: {
        AND: [
          // Don't return the current user
          { id: { not: auth.userId } },
          // Not deleted
          { deletedAt: null },
          // Has a username
          { username: { not: null } },
          // Public profile
          { profileVisibility: 'public' },
          // Has at least some followers
          { followersCount: { gt: 0 } },
          // Not blocked
          { id: { notIn: Array.from(blockedUserIds) } },
          // Cursor for pagination
          cursorCondition,
        ],
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        profilePictureUrl: true,
        profileSlug: true,
        bio: true,
        followersCount: true,
        publicProphecyCount: true,
      },
      orderBy: [
        { followersCount: 'desc' },
        { publicProphecyCount: 'desc' },
        { createdAt: 'desc' },
      ],
      take: limit + 1, // Fetch one extra to check if there are more
    });

    // Check if there are more results
    const hasMore = users.length > limit;
    const resultsToReturn = hasMore ? users.slice(0, limit) : users;
    const nextCursor = hasMore ? resultsToReturn[resultsToReturn.length - 1].id : null;

    const response = {
      users: resultsToReturn.map(u => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        profilePictureUrl: u.profilePictureUrl,
        profileSlug: u.profileSlug,
        bio: u.bio,
        followersCount: u.followersCount,
        publicProphecyCount: u.publicProphecyCount,
      })),
      nextCursor,
      hasMore,
    };

    console.log('[Popular Users] Returning', response.users.length, 'users, hasMore:', hasMore);
    return NextResponse.json(response);
  } catch (error) {
    console.error('Popular users error:', error);
    return NextResponse.json({ error: 'Failed to fetch popular users' }, { status: 500 });
  }
}

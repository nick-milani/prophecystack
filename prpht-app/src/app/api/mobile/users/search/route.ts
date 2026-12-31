import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/users/search
 * 
 * Search for users by username or display name
 * Only returns users with public profiles or profiles visible to followers
 * 
 * Query params:
 * - q: Search query (required, min 1 char)
 * - limit: Max results (default 20)
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      console.error('[User Search] Unauthorized request');
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const searchParams = req.nextUrl.searchParams;
    const query = searchParams.get('q')?.trim() || '';
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50);
    console.log('[User Search] Request from user:', auth.userId, 'Query:', query, 'Limit:', limit);

    if (!query) {
      return NextResponse.json({ users: [] });
    }

    // Remove @ prefix if present
    const cleanQuery = query.replace(/^@/, '').toLowerCase();

    if (cleanQuery.length === 0) {
      return NextResponse.json({ users: [] });
    }

    // Search users by username or display name
    // Only return users with public profiles OR users the current user follows
    const users = await prisma.user.findMany({
      where: {
        AND: [
          // Don't return the current user
          { id: { not: auth.userId } },
          // Not deleted
          { deletedAt: null },
          // Has a username
          { username: { not: null } },
          // Match query
          {
            OR: [
              { username: { contains: cleanQuery, mode: 'insensitive' } },
              { displayName: { contains: cleanQuery, mode: 'insensitive' } },
            ],
          },
          // Profile visibility check
          {
            OR: [
              // Public profiles
              { profileVisibility: 'public' },
              // Users that the current user follows (if they have followers-only visibility)
              {
                AND: [
                  { profileVisibility: 'followers' },
                  {
                    followers: {
                      some: { followerId: auth.userId },
                    },
                  },
                ],
              },
            ],
          },
          // Note: Message preference filter removed - users should be searchable regardless
          // of messaging settings. Message preferences should only be checked when actually
          // sending a message, not when searching for users.
        ],
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        profilePictureUrl: true,
        profileSlug: true,
        bio: true,
      },
      take: limit,
      orderBy: [
        // Exact username matches first
        { username: 'asc' },
      ],
    });

    // Sort results: exact username matches first, then starts-with, then contains
    const sortedUsers = users.sort((a, b) => {
      const aUsername = a.username?.toLowerCase() || '';
      const bUsername = b.username?.toLowerCase() || '';
      
      // Exact match
      if (aUsername === cleanQuery && bUsername !== cleanQuery) return -1;
      if (bUsername === cleanQuery && aUsername !== cleanQuery) return 1;
      
      // Starts with
      if (aUsername.startsWith(cleanQuery) && !bUsername.startsWith(cleanQuery)) return -1;
      if (bUsername.startsWith(cleanQuery) && !aUsername.startsWith(cleanQuery)) return 1;
      
      // Alphabetical
      return aUsername.localeCompare(bUsername);
    });

    const response = {
      users: sortedUsers.map(u => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        profilePictureUrl: u.profilePictureUrl,
        profileSlug: u.profileSlug,
        bio: u.bio,
      })),
    };
    console.log('[User Search] Returning', response.users.length, 'users');
    return NextResponse.json(response);
  } catch (error) {
    console.error('User search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}

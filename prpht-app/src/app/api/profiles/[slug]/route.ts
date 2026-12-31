/**
 * GET /api/profiles/:slug
 * Get a public user profile by their @username
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const session = await getSession(req);
    const currentUserId = session?.user?.id;

    // Find user by profile slug
    const user = await prisma.user.findFirst({
      where: {
        profileSlug: slug.toLowerCase(),
        deletedAt: null,
      },
      select: {
        id: true,
        profileSlug: true,
        displayName: true,
        bio: true,
        profileVisibility: true,
        profilePictureUrl: true,
        followersCount: true,
        followingCount: true,
        publicProphecyCount: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check visibility
    if (user.profileVisibility === 'hidden') {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (user.profileVisibility === 'private') {
      // Private profiles need share link
      return NextResponse.json(
        { error: 'This profile is private' },
        { status: 403 }
      );
    }

    // Get follow status if logged in
    let isFollowing = false;
    let followStatus = null;
    if (currentUserId && currentUserId !== user.id) {
      const follow = await prisma.userFollow.findUnique({
        where: {
          followerId_followingId: {
            followerId: currentUserId,
            followingId: user.id,
          },
        },
      });
      isFollowing = follow?.status === 'approved';
      followStatus = follow?.status || null;
    }

    // Get user's public prophecies
    const publicProphecies = await prisma.prophecy.findMany({
      where: {
        createdByUserId: user.id,
        visibility: 'public',
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        description: true,
        settings: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return NextResponse.json({
      user: {
        ...user,
        isOwnProfile: currentUserId === user.id,
        isFollowing,
        followStatus,
      },
      prophecies: publicProphecies,
    });
  } catch (error) {
    console.error('Error fetching profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

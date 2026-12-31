/**
 * GET /api/profiles/share/:token
 * Access a profile via private share link
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const session = await getSession(req);
    const currentUserId = session?.user?.id;

    // Find user by share token
    const user = await prisma.user.findFirst({
      where: {
        profileShareToken: token,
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
      return NextResponse.json({ error: 'Invalid share link' }, { status: 404 });
    }

    // Hidden profiles can't be accessed even with share link
    if (user.profileVisibility === 'hidden') {
      return NextResponse.json({ error: 'This profile is not available' }, { status: 404 });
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

    // Get user's public/shareable prophecies
    const prophecies = await prisma.prophecy.findMany({
      where: {
        createdByUserId: user.id,
        visibility: { in: ['public', 'shareable', 'unlisted'] },
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        description: true,
        settings: true,
        status: true,
        visibility: true,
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
        accessedVia: 'share_link',
      },
      prophecies,
    });
  } catch (error) {
    console.error('Error fetching profile via share link:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

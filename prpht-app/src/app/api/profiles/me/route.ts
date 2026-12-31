/**
 * GET/PATCH /api/profiles/me
 * Get or update the current user's profile settings
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';
import { nanoid } from 'nanoid';

const updateProfileSchema = z.object({
  profileSlug: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/).optional(),
  displayName: z.string().max(100).optional(),
  bio: z.string().max(500).optional(),
  profileVisibility: z.enum(['hidden', 'private', 'unlisted', 'public']).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        profileSlug: true,
        displayName: true,
        bio: true,
        profileVisibility: true,
        profileShareToken: true,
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

    // Generate share URL if profile is private/unlisted
    let profileShareUrl = null;
    if (user.profileVisibility === 'private' || user.profileVisibility === 'unlisted') {
      if (!user.profileShareToken) {
        // Generate a share token if none exists
        const token = nanoid(16);
        await prisma.user.update({
          where: { id: session.user.id },
          data: { profileShareToken: token },
        });
        user.profileShareToken = token;
      }
      profileShareUrl = `/u/share/${user.profileShareToken}`;
    }

    // Generate public profile URL if profile has a slug
    const publicProfileUrl = user.profileSlug ? `/@${user.profileSlug}` : null;

    return NextResponse.json({
      ...user,
      profileShareUrl,
      publicProfileUrl,
    });
  } catch (error) {
    console.error('Error fetching profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const data = updateProfileSchema.parse(body);

    // If updating slug, check for uniqueness
    if (data.profileSlug) {
      const existingUser = await prisma.user.findFirst({
        where: {
          profileSlug: data.profileSlug.toLowerCase(),
          NOT: { id: session.user.id },
        },
      });

      if (existingUser) {
        return NextResponse.json(
          { error: 'This username is already taken' },
          { status: 409 }
        );
      }

      // Normalize slug to lowercase
      data.profileSlug = data.profileSlug.toLowerCase();
    }

    // Generate share token if moving to private/unlisted and none exists
    let profileShareToken = undefined;
    if (data.profileVisibility === 'private' || data.profileVisibility === 'unlisted') {
      const currentUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { profileShareToken: true },
      });
      if (!currentUser?.profileShareToken) {
        profileShareToken = nanoid(16);
      }
    }

    const user = await prisma.user.update({
      where: { id: session.user.id },
      data: {
        ...data,
        ...(profileShareToken && { profileShareToken }),
      },
      select: {
        id: true,
        profileSlug: true,
        displayName: true,
        bio: true,
        profileVisibility: true,
        profileShareToken: true,
        profilePictureUrl: true,
        followersCount: true,
        followingCount: true,
        publicProphecyCount: true,
      },
    });

    return NextResponse.json(user);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error updating profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

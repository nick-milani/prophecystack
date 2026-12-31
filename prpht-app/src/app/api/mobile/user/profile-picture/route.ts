import { NextRequest, NextResponse } from 'next/server';
import { put, del } from '@vercel/blob';
import { prisma } from '@/lib/db/prisma';
import { verifyAccessToken, extractBearerToken } from '@/lib/auth-mobile';

/**
 * POST /api/mobile/user/profile-picture
 * Upload a profile picture
 */
export async function POST(req: NextRequest) {
  try {
    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAccessToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // Validate file type
    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'File must be an image' }, { status: 400 });
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File must be less than 5MB' }, { status: 400 });
    }

    // Get the current user to check for existing profile picture
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { profilePictureUrl: true },
    });

    // Delete old profile picture if exists
    if (user?.profilePictureUrl) {
      try {
        await del(user.profilePictureUrl);
      } catch (error) {
        console.error('Error deleting old profile picture:', error);
      }
    }

    // Upload new profile picture
    const blob = await put(`profile-pictures/${payload.sub}-${Date.now()}.jpg`, file, {
      access: 'public',
      contentType: file.type,
    });

    // Update user record with new profile picture URL
    await prisma.user.update({
      where: { id: payload.sub },
      data: { profilePictureUrl: blob.url },
    });

    return NextResponse.json({ url: blob.url });
  } catch (error) {
    console.error('Error uploading profile picture:', error);
    return NextResponse.json({ error: 'Failed to upload profile picture' }, { status: 500 });
  }
}

/**
 * DELETE /api/mobile/user/profile-picture
 * Remove profile picture
 */
export async function DELETE(req: NextRequest) {
  try {
    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAccessToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { profilePictureUrl: true },
    });

    if (user?.profilePictureUrl) {
      try {
        await del(user.profilePictureUrl);
      } catch (error) {
        console.error('Error deleting profile picture:', error);
      }

      await prisma.user.update({
        where: { id: payload.sub },
        data: { profilePictureUrl: null },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing profile picture:', error);
    return NextResponse.json({ error: 'Failed to remove profile picture' }, { status: 500 });
  }
}


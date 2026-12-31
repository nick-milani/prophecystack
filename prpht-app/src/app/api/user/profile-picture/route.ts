import { NextRequest, NextResponse } from 'next/server';
import { put, del } from '@vercel/blob';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

// POST - Upload profile picture
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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
      where: { id: session.user.id },
      select: { profilePictureUrl: true },
    });

    // Delete old profile picture if exists
    if (user?.profilePictureUrl) {
      try {
        await del(user.profilePictureUrl);
      } catch (error) {
        // Ignore errors deleting old file
        console.error('Error deleting old profile picture:', error);
      }
    }

    // Upload new profile picture
    const blob = await put(`profile-pictures/${session.user.id}-${Date.now()}.jpg`, file, {
      access: 'public',
      contentType: 'image/jpeg',
    });

    // Update user record with new profile picture URL
    await prisma.user.update({
      where: { id: session.user.id },
      data: { profilePictureUrl: blob.url },
    });

    return NextResponse.json({ url: blob.url });
  } catch (error) {
    console.error('Error uploading profile picture:', error);
    return NextResponse.json({ error: 'Failed to upload profile picture' }, { status: 500 });
  }
}

// DELETE - Remove profile picture
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { profilePictureUrl: true },
    });

    if (user?.profilePictureUrl) {
      try {
        await del(user.profilePictureUrl);
      } catch (error) {
        console.error('Error deleting profile picture:', error);
      }

      await prisma.user.update({
        where: { id: session.user.id },
        data: { profilePictureUrl: null },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing profile picture:', error);
    return NextResponse.json({ error: 'Failed to remove profile picture' }, { status: 500 });
  }
}


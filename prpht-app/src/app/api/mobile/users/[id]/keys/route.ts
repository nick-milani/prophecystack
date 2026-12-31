import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/users/:id/keys
 * Get a user's public encryption key
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: targetUserId } = await params;

    // Get the user's public key
    const key = await prisma.userEncryptionKey.findUnique({
      where: { userId: targetUserId },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            profileSlug: true,
          },
        },
      },
    });

    if (!key) {
      return NextResponse.json({
        hasKey: false,
        user: null,
        publicKey: null,
      });
    }

    return NextResponse.json({
      hasKey: true,
      user: {
        id: key.user.id,
        displayName: key.user.displayName,
        profileSlug: key.user.profileSlug,
      },
      publicKey: key.publicKey,
      keyType: key.keyType,
    });
  } catch (error) {
    console.error('Error getting user encryption key:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

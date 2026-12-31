import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const registerKeySchema = z.object({
  publicKey: z.string().min(32), // Base64 encoded public key
  keyType: z.enum(['curve25519']).optional().default('curve25519'),
});

/**
 * GET /api/mobile/users/keys
 * Get current user's public key
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const key = await prisma.userEncryptionKey.findUnique({
      where: { userId: auth.userId },
    });

    return NextResponse.json({
      hasKey: !!key,
      publicKey: key?.publicKey || null,
      keyType: key?.keyType || null,
      createdAt: key?.createdAt?.toISOString() || null,
    });
  } catch (error) {
    console.error('Error getting encryption key:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/mobile/users/keys
 * Register or update user's public encryption key
 * The private key never leaves the device
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = registerKeySchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.issues }, { status: 400 });
    }

    const { publicKey, keyType } = parsed.data;

    // Upsert the key (replace if exists)
    const key = await prisma.userEncryptionKey.upsert({
      where: { userId: auth.userId },
      create: {
        userId: auth.userId,
        publicKey,
        keyType,
      },
      update: {
        publicKey,
        keyType,
      },
    });

    return NextResponse.json({
      success: true,
      publicKey: key.publicKey,
      keyType: key.keyType,
      createdAt: key.createdAt.toISOString(),
    });
  } catch (error) {
    console.error('Error registering encryption key:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const registerSchema = z.object({
  token: z.string().min(10),
  platform: z.enum(['ios', 'android']).default('ios'),
});

/**
 * POST /api/mobile/push/register
 * 
 * Registers a device token for push notifications.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { token, platform } = registerSchema.parse(body);

    // Upsert device token
    await prisma.mobileDeviceToken.upsert({
      where: { token },
      update: {
        userId: auth.userId,
        platform,
        updatedAt: new Date(),
      },
      create: {
        userId: auth.userId,
        token,
        platform,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error registering push token:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid token format' },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/mobile/push/register
 * 
 * Unregisters a device token.
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { token } = z.object({ token: z.string() }).parse(body);

    await prisma.mobileDeviceToken.deleteMany({
      where: {
        token,
        userId: auth.userId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error unregistering push token:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}


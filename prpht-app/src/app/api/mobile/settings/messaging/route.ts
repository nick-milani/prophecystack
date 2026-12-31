import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const updatePreferenceSchema = z.object({
  messagePreference: z.enum(['anyone', 'following_only', 'none']),
});

/**
 * GET /api/mobile/settings/messaging
 * Get current message preference
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { messagePreference: true },
    });

    return NextResponse.json({
      messagePreference: user?.messagePreference || 'anyone',
    });
  } catch (error) {
    console.error('Error getting message preference:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * PUT /api/mobile/settings/messaging
 * Update message preference
 */
export async function PUT(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = updatePreferenceSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.issues }, { status: 400 });
    }

    const { messagePreference } = parsed.data;

    await prisma.user.update({
      where: { id: auth.userId },
      data: { messagePreference },
    });

    return NextResponse.json({
      success: true,
      messagePreference,
    });
  } catch (error) {
    console.error('Error updating message preference:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

const VALID_TIERS = ['free', 'starter', 'pro', 'business', 'enterprise'];

/**
 * GET /api/admin/users/[id]/tier
 * Get user's current subscription tier
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userIsAdmin = await isSystemAdmin(session.user.id);
    if (!userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: userId } = await params;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        subscriptionTier: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({
      userId: user.id,
      email: user.email,
      name: user.displayName,
      subscriptionTier: user.subscriptionTier || null,
    });
  } catch (error) {
    console.error('Error getting user tier:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/users/[id]/tier
 * Update user's subscription tier
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userIsAdmin = await isSystemAdmin(session.user.id);
    if (!userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: userId } = await params;
    const body = await req.json();
    const { tier } = body;

    if (!tier || !VALID_TIERS.includes(tier.toLowerCase())) {
      return NextResponse.json(
        { error: `Invalid tier. Must be one of: ${VALID_TIERS.join(', ')}` },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, subscriptionTier: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { subscriptionTier: tier.toLowerCase() },
      select: {
        id: true,
        email: true,
        displayName: true,
        subscriptionTier: true,
      },
    });

    return NextResponse.json({
      success: true,
      user: updatedUser,
      message: `Updated ${updatedUser.email} to ${tier} tier`,
    });
  } catch (error) {
    console.error('Error updating user tier:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

const VALID_TIERS = ['free', 'starter', 'pro', 'business', 'enterprise'];

/**
 * PATCH /api/admin/users/by-email/[email]/tier
 * Update user's subscription tier by email
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ email: string }> }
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

    const { email } = await params;
    const body = await req.json();
    const { tier } = body;

    if (!tier || !VALID_TIERS.includes(tier.toLowerCase())) {
      return NextResponse.json(
        { error: `Invalid tier. Must be one of: ${VALID_TIERS.join(', ')}` },
        { status: 400 }
      );
    }

    // Decode email from URL (may be encoded)
    const decodedEmail = decodeURIComponent(email);

    const user = await prisma.user.findUnique({
      where: { email: decodedEmail },
      select: { id: true, email: true, displayName: true, subscriptionTier: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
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

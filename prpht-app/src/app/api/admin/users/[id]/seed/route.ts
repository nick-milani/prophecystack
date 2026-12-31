import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { seedUserData } from '@/lib/seed/seed-user-data';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is system admin
    const userIsAdmin = await isSystemAdmin(session.user.id);
    if (!userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: targetUserId } = await params;

    // Check if target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Parse request body for refresh flag
    let isRefresh = false;
    try {
      const body = await req.json();
      isRefresh = body.refresh === true;
    } catch {
      // No body or invalid JSON - default to non-refresh
    }

    // Only allow refresh for test accounts
    if (isRefresh && !targetUser.isTestAccount) {
      return NextResponse.json(
        { error: 'Can only refresh seed data for test accounts' },
        { status: 400 }
      );
    }

    // Seed the data
    const result = await seedUserData(targetUserId, isRefresh);

    if (!result.success) {
      return NextResponse.json({ error: result.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error: any) {
    console.error('Error seeding user data:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

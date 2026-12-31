import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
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

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const userId = resolvedParams.id;

    const body = await req.json();
    const { agentContext } = body;

    // Update user's agent context
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        agentContext: agentContext || null,
      },
      select: {
        id: true,
        email: true,
        agentContext: true,
      },
    });

    return NextResponse.json({
      success: true,
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('Error updating user context:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

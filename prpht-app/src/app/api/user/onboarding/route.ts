import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

// POST - Mark onboarding as complete
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { completed, skipped } = await req.json();

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        isOnboarded: completed ?? true,
        onboardingSkipped: skipped ?? false,
        onboardingCompletedAt: completed ? new Date() : null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating onboarding status:', error);
    return NextResponse.json({ error: 'Failed to update onboarding status' }, { status: 500 });
  }
}

// DELETE - Reset onboarding (for "Replay Tutorial")
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        isOnboarded: false,
        onboardingSkipped: false,
        onboardingCompletedAt: null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error resetting onboarding:', error);
    return NextResponse.json({ error: 'Failed to reset onboarding' }, { status: 500 });
  }
}


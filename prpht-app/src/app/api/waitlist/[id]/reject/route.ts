import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { sendWaitlistRejectionEmail } from '@/lib/email';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    // In production, check if user is admin
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const entryId = resolvedParams.id;

    if (!entryId) {
      return NextResponse.json({ error: 'Entry ID is required' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const { reason } = body;

    // Get current entry to preserve notes
    const currentEntry = await prisma.waitlistEntry.findUnique({
      where: { id: entryId },
    });

    if (!currentEntry) {
      return NextResponse.json({ error: 'Waitlist entry not found' }, { status: 404 });
    }

    const entry = await prisma.waitlistEntry.update({
      where: { id: entryId },
      data: {
        status: 'rejected',
        approvedBy: session.user.id,
        notes: reason || currentEntry?.notes || null,
      },
    });

    // Send rejection email if enabled (non-blocking)
    sendWaitlistRejectionEmail(entry.email, reason).catch((error) => {
      console.error('Failed to send rejection email:', error);
      // Don't fail the request if email fails
    });

    return NextResponse.json({ success: true, entry });
  } catch (error: any) {
    console.error('Waitlist rejection error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


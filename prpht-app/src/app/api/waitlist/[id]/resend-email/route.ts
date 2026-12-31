import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { sendWaitlistApprovalEmail } from '@/lib/email';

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

    // Check if entry exists
    const entry = await prisma.waitlistEntry.findUnique({
      where: { id: entryId },
    });

    if (!entry) {
      return NextResponse.json({ error: 'Waitlist entry not found' }, { status: 404 });
    }

    // Only send email if entry is approved
    if (entry.status !== 'approved') {
      return NextResponse.json(
        { error: 'Can only resend email for approved entries' },
        { status: 400 }
      );
    }

    // Send approval email
    try {
      const emailSent = await sendWaitlistApprovalEmail(entry.email);
      
      if (!emailSent) {
        console.error(`Failed to send email to ${entry.email} - check server logs above`);
        // Check if it's an API key issue
        if (!process.env.RESEND_API_KEY) {
          return NextResponse.json(
            { error: 'Email service not configured. RESEND_API_KEY is missing.' },
            { status: 503 }
          );
        }
        return NextResponse.json(
          { error: 'Failed to send email. Check server logs for details.' },
          { status: 500 }
        );
      }

      return NextResponse.json({ success: true, message: 'Email sent successfully' });
    } catch (emailError: any) {
      console.error('Email sending exception:', emailError);
      return NextResponse.json(
        { error: `Email sending failed: ${emailError.message || 'Unknown error'}` },
        { status: 500 }
      );
    }
  } catch (error: any) {
    console.error('Resend email route error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


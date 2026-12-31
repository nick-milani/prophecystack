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
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if current user is a system admin
    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });

    if (!currentUser?.isSystemAdmin) {
      return NextResponse.json({ error: 'Forbidden - System admin access required' }, { status: 403 });
    }

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const userId = resolvedParams.id;

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    // Get the target user
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, deletedAt: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (targetUser.deletedAt) {
      return NextResponse.json(
        { error: 'Cannot send email to a deleted user' },
        { status: 400 }
      );
    }

    // Send welcome email
    try {
      const emailSent = await sendWaitlistApprovalEmail(targetUser.email);
      
      if (!emailSent) {
        console.error(`Failed to send email to ${targetUser.email} - check server logs above`);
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

      return NextResponse.json({ 
        success: true, 
        message: `Welcome email sent to ${targetUser.email}` 
      });
    } catch (emailError: any) {
      console.error('Email sending exception:', emailError);
      return NextResponse.json(
        { error: `Email sending failed: ${emailError.message || 'Unknown error'}` },
        { status: 500 }
      );
    }
  } catch (error: any) {
    console.error('Resend welcome email route error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


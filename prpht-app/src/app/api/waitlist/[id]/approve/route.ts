import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { sendWaitlistApprovalEmail } from '@/lib/email';
import { randomUUID } from 'crypto';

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

    // Check if entry exists first
    const existingEntry = await prisma.waitlistEntry.findUnique({
      where: { id: entryId },
    });

    if (!existingEntry) {
      return NextResponse.json({ error: 'Waitlist entry not found' }, { status: 404 });
    }

    // Get agentContext from request body if provided
    const body = await req.json().catch(() => ({}));
    const { agentContext, resendEmail } = body;

    // If already approved and resendEmail is true, just resend the email
    if (existingEntry.status === 'approved' && resendEmail) {
      await sendWaitlistApprovalEmail(existingEntry.email).catch((error) => {
        console.error('Failed to send approval email:', error);
      });
      return NextResponse.json({ success: true, entry: existingEntry, message: 'Email resent' });
    }

    // If already approved without resendEmail flag, allow re-approval (update timestamp)
    const isReapproval = existingEntry.status === 'approved';

    // Handle agentContext - if provided, update it in notes
    let updatedNotes = existingEntry.notes || '';
    if (agentContext) {
      // Remove old agentContext if it exists
      updatedNotes = updatedNotes.replace(/\n\n\[Agent Context\]:\s*.+$/s, '').trim();
      // Add new agentContext
      updatedNotes = updatedNotes
        ? `${updatedNotes}\n\n[Agent Context]: ${agentContext}`
        : `[Agent Context]: ${agentContext}`;
    }

    const entry = await prisma.waitlistEntry.update({
      where: { id: entryId },
      data: {
        status: 'approved',
        approvedBy: session.user.id,
        approvedAt: new Date(), // Update timestamp on re-approval
        notes: updatedNotes,
      },
    });

    // Create or update user account for approved waitlist entry
    const existingUser = await prisma.user.findUnique({
      where: { email: entry.email },
    });

    if (existingUser) {
      // Update existing user's agentContext if provided
      // Also mark as waitlist user with pro tier if not already set
      await prisma.user.update({
        where: { id: existingUser.id },
        data: { 
          agentContext: agentContext || existingUser.agentContext,
          // Give waitlist users "pro" tier as early adopter perk
          isWaitlistUser: true,
          subscriptionTier: existingUser.subscriptionTier || 'pro',
        },
      });
    } else {
      // Create user account for approved waitlist entry
      // They'll set their password when they sign up
      // Waitlist users get "pro" tier as early adopter perk
      // NOTE: Do NOT create org/workspace here - they will be created during signup flow
      // This ensures users can choose their own org/workspace names during desktop signup
      await prisma.user.create({
        data: {
          id: randomUUID(),
          email: entry.email,
          emailVerified: false,
          isOnboarded: false,
          agentContext: agentContext || null,
          isWaitlistUser: true,
          subscriptionTier: 'pro', // Early adopter perk
          // No passwordHash - they'll set it during signup
          // No org/workspace - they'll be created during signup flow
        },
      });
    }

    // Send approval email (non-blocking)
    sendWaitlistApprovalEmail(entry.email)
      .then((success) => {
        if (success) {
          console.log(`Approval email sent successfully to ${entry.email}`);
        } else {
          console.warn(`Failed to send approval email to ${entry.email} - check logs above`);
        }
      })
      .catch((error) => {
        console.error('Failed to send approval email:', error);
        // Log the error but don't fail the request
        // The user account is still created and approved, just no email sent
        // Admin can see the error in logs and fix the email configuration
      });

    return NextResponse.json({ success: true, entry });
  } catch (error: any) {
    console.error('Waitlist approval error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


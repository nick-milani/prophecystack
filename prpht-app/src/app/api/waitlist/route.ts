import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth';
import { sendWaitlistApprovalEmail, sendWaitlistSignupNotificationEmail } from '@/lib/email';
import { z } from 'zod';
import { randomUUID } from 'crypto';

const waitlistSchema = z.object({
  email: z.string().email(),
  notes: z.string().optional(),
  agentContext: z.string().optional(),
  approveImmediately: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, notes, agentContext, approveImmediately } = waitlistSchema.parse(body);

    // Check if this is an admin request (has session)
    const session = await getSession(req);
    const isAdmin = !!session?.user?.id;

    // Check if email already exists
    const existing = await prisma.waitlistEntry.findUnique({
      where: { email },
    });

    if (existing) {
      return NextResponse.json(
        { error: 'Email already on waitlist' },
        { status: 400 }
      );
    }

    // Notes and agentContext are now the same thing
    // Use agentContext if explicitly provided, otherwise use notes
    const finalAgentContext = agentContext || notes || null;
    
    // Store notes directly (no marker needed - notes IS the agentContext)
    const entryNotes = notes || null;

    // Determine status - only admins can approve immediately
    const status = isAdmin && approveImmediately ? 'approved' : 'pending';

    // Create waitlist entry
    const entry = await prisma.waitlistEntry.create({
      data: {
        id: randomUUID(),
        email,
        status,
        notes: entryNotes,
        ...(status === 'approved' && session?.user?.id
          ? {
              approvedBy: session.user.id,
              approvedAt: new Date(),
            }
          : {}),
      },
    });

    // Send admin notification for new waitlist signup (non-blocking)
    if (status === 'pending') {
      sendWaitlistSignupNotificationEmail({ email, notes: entryNotes })
        .then((success) => {
          if (success) {
            console.log(`Waitlist signup notification sent for ${email}`);
          }
        })
        .catch((error) => {
          console.error('Failed to send waitlist signup notification:', error);
        });
    }

    // If approved immediately, send email and update user if exists
    if (status === 'approved') {
      // Update existing user's agentContext if they exist
      const existingUser = await prisma.user.findUnique({
        where: { email },
      });

      if (existingUser && finalAgentContext) {
        await prisma.user.update({
          where: { id: existingUser.id },
          data: { agentContext: finalAgentContext },
        });
      }

      // Send approval email (non-blocking)
      sendWaitlistApprovalEmail(email)
        .then((success) => {
          if (success) {
            console.log(`Approval email sent successfully to ${email}`);
          } else {
            console.warn(`Failed to send approval email to ${email} - check logs above`);
          }
        })
        .catch((error) => {
          console.error('Failed to send approval email:', error);
        });
    }

    return NextResponse.json({
      success: true,
      message: approveImmediately ? 'Added and approved' : 'Added to waitlist',
      id: entry.id,
      entry,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid email address' },
        { status: 400 }
      );
    }

    console.error('Waitlist signup error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

// Admin endpoint to list waitlist entries
export async function GET(req: NextRequest) {
  try {
    // In production, add admin authentication here
    const searchParams = req.nextUrl.searchParams;
    const status = searchParams.get('status');

    const where: any = {};
    if (status && status !== 'all') {
      where.status = status;
    }

    const entries = await prisma.waitlistEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // For approved entries, check if user has signed up
    const entriesWithSignupStatus = await Promise.all(
      entries.map(async (entry) => {
        if (entry.status === 'approved') {
          const user = await prisma.user.findUnique({
            where: { email: entry.email },
            select: {
              passwordHash: true,
              googleId: true,
            },
          });

          return {
            ...entry,
            hasPasswordHash: !!user?.passwordHash,
            hasGoogleId: !!user?.googleId,
            hasSignedUp: !!(user?.passwordHash || user?.googleId),
          };
        }
        return {
          ...entry,
          hasPasswordHash: false,
          hasGoogleId: false,
          hasSignedUp: false,
        };
      })
    );

    return NextResponse.json(entriesWithSignupStatus);
  } catch (error: any) {
    console.error('Waitlist fetch error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}


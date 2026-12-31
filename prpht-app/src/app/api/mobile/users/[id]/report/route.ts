import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const reportSchema = z.object({
  reason: z.enum(['harassment', 'spam', 'inappropriate', 'other']),
  details: z.string().optional(),
  messageId: z.string().optional(),
});

/**
 * POST /api/mobile/users/:id/report
 * Report a user for moderation
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: targetUserId } = await params;
    const body = await req.json();
    const parsed = reportSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.issues }, { status: 400 });
    }

    const { reason, details, messageId } = parsed.data;

    // Can't report yourself
    if (auth.userId === targetUserId) {
      return NextResponse.json({ error: 'Cannot report yourself' }, { status: 400 });
    }

    // Check if target user exists
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check for recent duplicate reports from same user
    const recentReport = await prisma.userReport.findFirst({
      where: {
        reporterId: auth.userId,
        reportedUserId: targetUserId,
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
        },
      },
    });

    if (recentReport) {
      return NextResponse.json({ 
        error: 'You have already reported this user recently. Our team will review the report.' 
      }, { status: 400 });
    }

    // Create report
    const report = await prisma.userReport.create({
      data: {
        reporterId: auth.userId,
        reportedUserId: targetUserId,
        reason,
        details,
        messageId,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Report submitted. Our team will review it.',
      reportId: report.id,
    });
  } catch (error) {
    console.error('Error reporting user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

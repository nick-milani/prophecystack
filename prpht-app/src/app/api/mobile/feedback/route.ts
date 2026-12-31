import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { verifyAccessToken, extractBearerToken } from '@/lib/auth-mobile';
import { Resend } from 'resend';

// Initialize Resend for admin notifications
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// Admin email to notify
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';

/**
 * POST /api/mobile/feedback
 * 
 * Submit user feedback from mobile app
 */
export async function POST(req: NextRequest) {
  try {
    const token = extractBearerToken(req.headers.get('authorization'));
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAccessToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const { title, description, type } = await req.json();

    if (!title?.trim() || !description?.trim()) {
      return NextResponse.json(
        { error: 'Title and description are required' },
        { status: 400 }
      );
    }

    // Create bug with medium priority and autoFix disabled
    const bug = await prisma.bug.create({
      data: {
        title: `[Mobile Feedback] ${title.trim()}`,
        description: `Type: ${type || 'general'}\nSource: iOS App\n\n${description.trim()}`,
        priority: 'medium',
        autoFix: false,
        status: 'open',
        createdByUserId: payload.sub,
      },
    });

    // Get user info for the email
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { email: true },
    });

    // Send email notification to admin
    if (resend) {
      try {
        await resend.emails.send({
          from: process.env.RESEND_FROM_EMAIL || 'prophecystack <noreply@prophecystack.ai>',
          to: ADMIN_EMAIL,
          subject: `📱 Mobile Feedback: ${title.trim()}`,
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <h2 style="color: #00ff41; margin-bottom: 20px;">New Mobile App Feedback</h2>
              
              <div style="background: #1a1a2e; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                <p style="color: #888; margin: 0 0 5px 0; font-size: 12px;">FROM</p>
                <p style="color: #fff; margin: 0 0 15px 0;">${user?.email || 'Unknown User'}</p>
                
                <p style="color: #888; margin: 0 0 5px 0; font-size: 12px;">TYPE</p>
                <p style="color: #fff; margin: 0 0 15px 0;">${type || 'General Feedback'}</p>
                
                <p style="color: #888; margin: 0 0 5px 0; font-size: 12px;">SOURCE</p>
                <p style="color: #fff; margin: 0 0 15px 0;">📱 iOS Mobile App</p>
                
                <p style="color: #888; margin: 0 0 5px 0; font-size: 12px;">TITLE</p>
                <p style="color: #fff; margin: 0 0 15px 0; font-weight: bold;">${title.trim()}</p>
                
                <p style="color: #888; margin: 0 0 5px 0; font-size: 12px;">DESCRIPTION</p>
                <p style="color: #fff; margin: 0; white-space: pre-wrap;">${description.trim()}</p>
              </div>
              
              <a href="https://prophecystack.ai/admin/bugs" style="display: inline-block; background: #00ff41; color: #0a0a0a; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
                View in Bug Tracker
              </a>
              
              <p style="color: #666; font-size: 12px; margin-top: 20px;">
                Bug ID: ${bug.id} • Priority: Medium • Auto-fix: Disabled
              </p>
            </div>
          `,
        });
        console.log('[Mobile Feedback] Admin notification email sent');
      } catch (emailError) {
        console.error('[Mobile Feedback] Failed to send admin notification:', emailError);
        // Don't fail the request if email fails
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: 'Thank you for your feedback!' 
    }, { status: 201 });
  } catch (error) {
    console.error('Error submitting mobile feedback:', error);
    return NextResponse.json({ error: 'Failed to submit feedback' }, { status: 500 });
  }
}


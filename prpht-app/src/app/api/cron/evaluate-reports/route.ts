import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

interface AIEvaluation {
  severity: 'low' | 'medium' | 'high' | 'critical';
  recommendation: 'dismiss' | 'warning' | 'temp_block' | 'permanent_block';
  reasoning: string;
  confidence: number; // 0-100
}

/**
 * POST /api/cron/evaluate-reports
 * AI-powered evaluation of pending user reports
 * Run hourly via Vercel Cron
 */
export async function POST(req: NextRequest) {
  try {
    // Verify cron secret
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get pending reports
    const pendingReports = await prisma.userReport.findMany({
      where: {
        status: 'pending',
      },
      include: {
        reporter: {
          select: { id: true, email: true, displayName: true },
        },
        reportedUser: {
          select: { id: true, email: true, displayName: true, createdAt: true },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 50, // Process up to 50 reports per run
    });

    if (pendingReports.length === 0) {
      return NextResponse.json({ message: 'No pending reports', processed: 0 });
    }

    const results: { reportId: string; action: string; severity: string }[] = [];

    for (const report of pendingReports) {
      try {
        // Get context: previous reports against this user
        const previousReports = await prisma.userReport.count({
          where: {
            reportedUserId: report.reportedUserId,
            status: { in: ['actioned'] },
          },
        });

        // Get the reported message content if available
        let messageContent = null;
        if (report.messageId) {
          const message = await prisma.dMMessage.findUnique({
            where: { id: report.messageId },
            select: { 
              prophecyShareData: true, 
              messageType: true,
              // Note: encryptedContent can't be read by server
            },
          });
          if (message) {
            messageContent = {
              type: message.messageType,
              hasProphecyShare: !!message.prophecyShareData,
            };
          }
        }

        // Build context for AI evaluation
        const context = `
Report Details:
- Reason: ${report.reason}
- Details provided: ${report.details || 'None'}
- Message type: ${messageContent?.type || 'N/A'}
- Has prophecy share: ${messageContent?.hasProphecyShare || 'N/A'}

Reported User Context:
- Account age: ${Math.floor((Date.now() - new Date(report.reportedUser.createdAt).getTime()) / (24 * 60 * 60 * 1000))} days
- Previous actioned reports: ${previousReports}

Note: Message content is end-to-end encrypted and cannot be read. Evaluate based on pattern of behavior and report metadata.
`;

        // AI Evaluation
        const aiResponse = await anthropic.messages.create({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 500,
          messages: [
            {
              role: 'user',
              content: `You are a content moderation AI for a messaging app. Evaluate this user report and provide a recommendation.

${context}

Respond with ONLY a JSON object (no markdown):
{
  "severity": "low" | "medium" | "high" | "critical",
  "recommendation": "dismiss" | "warning" | "temp_block" | "permanent_block",
  "reasoning": "Brief explanation",
  "confidence": 0-100
}

Guidelines:
- dismiss: False report or minor issue
- warning: First-time minor offense, send warning
- temp_block: Repeated offenses or moderate severity
- permanent_block: Severe harassment, threats, or critical violations

Be fair but err on the side of protecting users from harassment.`,
            },
          ],
        });

        // Parse AI response
        const responseText = aiResponse.content[0].type === 'text' 
          ? aiResponse.content[0].text 
          : '';
        
        let evaluation: AIEvaluation;
        try {
          evaluation = JSON.parse(responseText);
        } catch {
          // Default to manual review if AI response is malformed
          evaluation = {
            severity: 'medium',
            recommendation: 'warning',
            reasoning: 'AI evaluation failed, defaulting to manual review',
            confidence: 0,
          };
        }

        // Determine action based on AI recommendation and confidence
        let actionTaken: string | null = null;
        
        // Only auto-action if confidence is high enough
        if (evaluation.confidence >= 70) {
          if (evaluation.recommendation === 'dismiss') {
            actionTaken = 'none';
          } else if (evaluation.recommendation === 'warning') {
            actionTaken = 'warning';
            // TODO: Send warning notification to user
          } else if (evaluation.recommendation === 'temp_block') {
            actionTaken = 'temp_block';
            // TODO: Implement temp block (e.g., 7 days)
          } else if (evaluation.recommendation === 'permanent_block') {
            // Don't auto-action permanent blocks, flag for human review
            actionTaken = null;
          }
        }

        // Update report with evaluation
        await prisma.userReport.update({
          where: { id: report.id },
          data: {
            status: actionTaken ? 'actioned' : 'reviewed',
            aiEvaluation: evaluation as unknown as undefined,
            aiEvaluatedAt: new Date(),
            actionTaken,
            actionTakenAt: actionTaken ? new Date() : null,
            actionTakenBy: actionTaken ? 'ai' : null,
          },
        });

        results.push({
          reportId: report.id,
          action: actionTaken || 'flagged_for_review',
          severity: evaluation.severity,
        });

      } catch (error) {
        console.error(`Error evaluating report ${report.id}:`, error);
        // Mark as reviewed with error
        await prisma.userReport.update({
          where: { id: report.id },
          data: {
            status: 'reviewed',
            aiEvaluation: { error: 'Evaluation failed' } as unknown as undefined,
            aiEvaluatedAt: new Date(),
          },
        });
      }
    }

    return NextResponse.json({
      message: 'Reports evaluated',
      processed: results.length,
      results,
    });

  } catch (error) {
    console.error('Error in report evaluation cron:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Also allow GET for Vercel Cron
export async function GET(req: NextRequest) {
  return POST(req);
}

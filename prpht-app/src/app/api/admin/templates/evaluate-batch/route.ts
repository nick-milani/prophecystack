/**
 * POST /api/admin/templates/evaluate-batch - Evaluate multiple templates
 * 
 * Body:
 * - templateIds: string[] - IDs to evaluate (if empty, evaluates all unevaluated)
 * - improve: boolean - Whether to try improving failed templates
 * - force: boolean - Re-evaluate even if already evaluated
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { evaluateTemplate, evaluateAndImprove } from '@/lib/templates/evaluator';
import { type PreBuiltTemplate } from '@/lib/templates';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true, email: true },
    });

    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await req.json();
    const { templateIds = [], improve = false, force = false } = body;

    // Check for required environment variables
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json({ 
        error: 'ANTHROPIC_API_KEY environment variable is not set. Template evaluation requires Anthropic API access.',
      }, { status: 500 });
    }

    // Get templates to evaluate
    let whereClause: Record<string, unknown> = {};
    
    if (templateIds.length > 0) {
      whereClause.id = { in: templateIds };
    } else if (!force) {
      // If no IDs specified and not forcing, only evaluate unevaluated templates
      whereClause.evaluationScore = null;
    }

    const templates = await prisma.dynamicTemplate.findMany({
      where: whereClause,
    });

    if (templates.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No templates to evaluate',
        results: [],
      });
    }

    const results: {
      id: string;
      name: string;
      score: number;
      passed: boolean;
      wasImproved: boolean;
      error?: string;
    }[] = [];

    for (const template of templates) {
      try {
        // Convert to PreBuiltTemplate format
        const templateForEval: PreBuiltTemplate = {
          id: template.templateId,
          name: template.name,
          description: template.description,
          category: template.category as PreBuiltTemplate['category'],
          icon: template.icon,
          sfSymbol: template.sfSymbol,
          viralAngle: template.viralAngle || 'Viral template',
          prompts: template.promptsJson as unknown as PreBuiltTemplate['prompts'],
          workflow: template.workflowJson as unknown as PreBuiltTemplate['workflow'],
        };

        let evaluation;
        let improvedTemplate = templateForEval;
        let attempts = 1;

        if (improve) {
          const result = await evaluateAndImprove(templateForEval);
          if (result) {
            evaluation = result.evaluation;
            improvedTemplate = result.template;
            attempts = result.attempts;
          } else {
            evaluation = await evaluateTemplate(templateForEval);
          }
        } else {
          evaluation = await evaluateTemplate(templateForEval);
        }

        const wasImproved = improve && improvedTemplate !== templateForEval;

        // Update template
        await prisma.dynamicTemplate.update({
          where: { id: template.id },
          data: {
            ...(wasImproved ? {
              name: improvedTemplate.name,
              description: improvedTemplate.description,
              viralAngle: improvedTemplate.viralAngle || null,
              promptsJson: improvedTemplate.prompts as unknown as any,
              workflowJson: improvedTemplate.workflow as unknown as any,
            } : {}),
            evaluationScore: evaluation.score,
            evaluationPassed: evaluation.passed,
            evaluationAttempts: attempts,
            evaluationBreakdown: evaluation.breakdown as unknown as any,
            evaluationIssues: evaluation.issues as unknown as any,
            evaluationSuggestions: evaluation.suggestions as unknown as any,
            evaluationMockOutput: evaluation.mockOutput as unknown as any,
            evaluatedAt: new Date(),
            evaluatedBy: session.user.id,
          },
        });

        results.push({
          id: template.id,
          name: wasImproved ? improvedTemplate.name : template.name,
          score: evaluation.score,
          passed: evaluation.passed,
          wasImproved,
        });

        // Small delay between evaluations to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 1000));
        
      } catch (err) {
        console.error(`Failed to evaluate template ${template.id}:`, err);
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        
        // Provide more specific error messages
        let userFriendlyError = errorMessage;
        if (errorMessage.includes('ANTHROPIC_API_KEY') || errorMessage.includes('API key')) {
          userFriendlyError = 'Missing or invalid Anthropic API key';
        } else if (errorMessage.includes('rate limit') || errorMessage.includes('429')) {
          userFriendlyError = 'Rate limit exceeded';
        } else if (errorMessage.includes('timeout') || errorMessage.includes('ETIMEDOUT')) {
          userFriendlyError = 'Request timed out';
        }
        
        results.push({
          id: template.id,
          name: template.name,
          score: 0,
          passed: false,
          wasImproved: false,
          error: userFriendlyError,
        });
      }
    }

    const passed = results.filter(r => r.passed).length;
    const failed = results.filter(r => !r.passed && !r.error).length;
    const errors = results.filter(r => r.error).length;
    const avgScore = results.filter(r => !r.error).reduce((sum, r) => sum + r.score, 0) / (results.length - errors || 1);

    return NextResponse.json({
      success: true,
      summary: {
        total: results.length,
        passed,
        failed,
        errors,
        avgScore: Math.round(avgScore * 10) / 10,
        improved: results.filter(r => r.wasImproved).length,
      },
      results,
      evaluatedBy: user.email,
    });
  } catch (error) {
    console.error('Error batch evaluating templates:', error);
    if (error instanceof Error) {
      console.error('Error stack:', error.stack);
      console.error('Error message:', error.message);
      
      // Provide more specific error messages
      let errorMessage = 'Batch evaluation failed';
      let statusCode = 500;
      
      if (error.message.includes('ANTHROPIC_API_KEY') || error.message.includes('API key')) {
        errorMessage = 'Anthropic API key is missing or invalid. Please check your environment variables.';
        statusCode = 500;
      } else if (error.message.includes('rate limit') || error.message.includes('429')) {
        errorMessage = 'Rate limit exceeded. Please wait a moment and try again.';
        statusCode = 429;
      } else if (error.message.includes('timeout') || error.message.includes('ETIMEDOUT')) {
        errorMessage = 'Request timed out. The evaluation took too long. Please try again.';
        statusCode = 504;
      } else {
        errorMessage = error.message || 'Batch evaluation failed';
      }
      
      return NextResponse.json({ 
        error: errorMessage,
        details: process.env.NODE_ENV === 'development' ? error.message : undefined,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      }, { status: statusCode });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

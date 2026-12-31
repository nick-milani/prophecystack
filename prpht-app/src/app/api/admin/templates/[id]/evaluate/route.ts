/**
 * POST /api/admin/templates/:id/evaluate - Re-evaluate a single template
 * 
 * Runs the evaluation pipeline on an existing template and updates its scores.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { evaluateTemplate, evaluateAndImprove } from '@/lib/templates/evaluator';
import { type PreBuiltTemplate } from '@/lib/templates';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { improve = false } = body;

    // Check for required environment variables
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json({ 
        error: 'ANTHROPIC_API_KEY environment variable is not set. Template evaluation requires Anthropic API access.',
      }, { status: 500 });
    }

    // Get the template
    const template = await prisma.dynamicTemplate.findUnique({
      where: { id },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Convert to PreBuiltTemplate format for evaluation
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
      // Try to improve if evaluation fails
      const result = await evaluateAndImprove(templateForEval);
      if (result) {
        evaluation = result.evaluation;
        improvedTemplate = result.template;
        attempts = result.attempts;
      } else {
        // Just evaluate without improvement
        evaluation = await evaluateTemplate(templateForEval);
      }
    } else {
      // Just evaluate
      evaluation = await evaluateTemplate(templateForEval);
    }

    // Update the template with evaluation results
    const updated = await prisma.dynamicTemplate.update({
      where: { id },
      data: {
        // Update template content if improved
        ...(improve && improvedTemplate !== templateForEval ? {
          name: improvedTemplate.name,
          description: improvedTemplate.description,
          viralAngle: improvedTemplate.viralAngle || null,
          promptsJson: improvedTemplate.prompts as unknown as any,
          workflowJson: improvedTemplate.workflow as unknown as any,
        } : {}),
        // Update evaluation data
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

    return NextResponse.json({
      success: true,
      template: {
        id: updated.id,
        templateId: updated.templateId,
        name: updated.name,
      },
      evaluation: {
        score: evaluation.score,
        passed: evaluation.passed,
        attempts,
        breakdown: evaluation.breakdown,
        issues: evaluation.issues,
        suggestions: evaluation.suggestions,
        mockOutput: evaluation.mockOutput,
      },
      wasImproved: improve && improvedTemplate !== templateForEval,
      evaluatedBy: user.email,
    });
  } catch (error) {
    console.error('Error evaluating template:', error);
    if (error instanceof Error) {
      console.error('Error stack:', error.stack);
      console.error('Error message:', error.message);
      
      // Provide more specific error messages
      let errorMessage = 'Evaluation failed';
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
      } else if (error.message.includes('model') || error.message.includes('invalid')) {
        errorMessage = `Model error: ${error.message}`;
        statusCode = 500;
      } else {
        errorMessage = error.message || 'Evaluation failed';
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

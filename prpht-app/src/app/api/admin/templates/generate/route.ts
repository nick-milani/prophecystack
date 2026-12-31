/**
 * POST /api/admin/templates/generate
 * 
 * Manually trigger AI template generation with quality evaluation.
 * Templates are evaluated and improved until they score >= 70/100.
 * Admin only endpoint.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { generateViralTemplate } from '@/lib/templates/rotation';
import { evaluateAndImprove } from '@/lib/templates/evaluator';
import { PROPHET_USER_ID } from '@/lib/constants/system-users';

const MAX_GENERATION_ATTEMPTS = 5;

interface GenerationResult {
  success: boolean;
  name?: string;
  score?: number;
  attempts?: number;
  breakdown?: {
    promptQuality: number;
    workflowFeasibility: number;
    integrationCheck: number;
    outputQuality: number;
    viralPotential: number;
  };
  error?: string;
  mockOutput?: {
    headline: string;
    preview: string;
  };
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });

    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await req.json();
    const { count = 5, category, skipEvaluation = false } = body;

    // Get existing template names to avoid duplicates
    const existingTemplates = await prisma.dynamicTemplate.findMany({
      select: { name: true },
    });
    const existingNames = existingTemplates.map(t => t.name);

    const results: GenerationResult[] = [];

    // Check for required environment variables
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json({ 
        error: 'ANTHROPIC_API_KEY environment variable is not set. Template generation requires Anthropic API access.',
      }, { status: 500 });
    }

    for (let i = 0; i < count; i++) {
      let totalAttempts = 0;
      let finalResult: GenerationResult | null = null;
      
      while (totalAttempts < MAX_GENERATION_ATTEMPTS && !finalResult?.success) {
        totalAttempts++;
        
        try {
          const template = await generateViralTemplate(
            [...existingNames, ...results.filter(r => r.success).map(r => r.name!)],
            category
          );

          if (!template) {
            continue; // Retry generation
          }

          // Skip evaluation if requested (for testing)
          if (skipEvaluation) {
            await prisma.dynamicTemplate.create({
              data: {
                templateId: template.id,
                name: template.name,
                description: template.description,
                category: template.category,
                icon: template.icon || '🔮',
                sfSymbol: template.sfSymbol || 'sparkles',
                viralAngle: template.viralAngle || null,
                promptsJson: template.prompts as any,
                workflowJson: template.workflow as any,
                isActive: true,
                isBuiltIn: false,
                generatedByAi: true,
                generatedAt: new Date(),
                activatedAt: new Date(),
                createdByUserId: null, // AI-generated templates don't need a creator
              },
            });
            
            finalResult = {
              success: true,
              name: template.name,
              score: -1, // Skipped
              attempts: totalAttempts,
            };
            break;
          }

          // Evaluate and improve the template
          const evalResult = await evaluateAndImprove(template);
          
          if (evalResult) {
            // Template passed! Save it with full evaluation data
            try {
              await prisma.dynamicTemplate.create({
                data: {
                  templateId: evalResult.template.id,
                  name: evalResult.template.name,
                  description: evalResult.template.description,
                  category: evalResult.template.category,
                  icon: evalResult.template.icon || '🔮',
                  sfSymbol: evalResult.template.sfSymbol || 'sparkles',
                  viralAngle: evalResult.template.viralAngle || null,
                  promptsJson: evalResult.template.prompts as any,
                  workflowJson: evalResult.template.workflow as any,
                  isActive: true,
                  isBuiltIn: false,
                  generatedByAi: true,
                  generatedAt: new Date(),
                  activatedAt: new Date(),
                  createdByUserId: null, // AI-generated templates don't need a creator
                  // Evaluation data
                  evaluationScore: evalResult.evaluation.score,
                  evaluationPassed: evalResult.evaluation.passed,
                  evaluationAttempts: totalAttempts + evalResult.attempts - 1,
                  evaluationBreakdown: evalResult.evaluation.breakdown as any,
                  evaluationIssues: evalResult.evaluation.issues as any,
                  evaluationSuggestions: evalResult.evaluation.suggestions as any,
                  evaluationMockOutput: evalResult.evaluation.mockOutput as any,
                  evaluatedAt: new Date(),
                  evaluatedBy: 'system',
                },
              });
            } catch (dbError) {
              console.error('Database error saving template:', dbError);
              if (dbError instanceof Error) {
                console.error('DB error message:', dbError.message);
                console.error('DB error stack:', dbError.stack);
              }
              throw dbError; // Re-throw to be caught by outer catch
            }
            
            finalResult = {
              success: true,
              name: evalResult.template.name,
              score: evalResult.evaluation.score,
              attempts: totalAttempts + evalResult.attempts - 1,
              breakdown: evalResult.evaluation.breakdown,
              mockOutput: evalResult.evaluation.mockOutput ? {
                headline: evalResult.evaluation.mockOutput.headline,
                preview: evalResult.evaluation.mockOutput.preview,
              } : undefined,
            };
          }
          // If evalResult is null, it means evaluation failed - loop will retry
          
        } catch (err) {
          console.error(`Generation attempt ${totalAttempts} failed:`, err);
          if (err instanceof Error) {
            console.error('Error stack:', err.stack);
            console.error('Error message:', err.message);
          }
        }
        
        // Delay before retry
        if (!finalResult && totalAttempts < MAX_GENERATION_ATTEMPTS) {
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
      }
      
      if (finalResult) {
        results.push(finalResult);
      } else {
        results.push({
          success: false,
          attempts: totalAttempts,
          error: `Failed after ${totalAttempts} attempts`,
        });
      }

      // Delay between templates
      if (i < count - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    const successful = results.filter(r => r.success).length;
    const avgScore = results
      .filter(r => r.success && r.score && r.score > 0)
      .reduce((sum, r) => sum + (r.score || 0), 0) / (successful || 1);

    return NextResponse.json({
      success: true,
      generated: successful,
      failed: count - successful,
      averageScore: Math.round(avgScore * 10) / 10,
      results,
      triggeredBy: session.user.email,
      evaluationEnabled: !skipEvaluation,
    });
  } catch (error) {
    console.error('Error generating templates:', error);
    if (error instanceof Error) {
      console.error('Error stack:', error.stack);
      console.error('Error message:', error.message);
      return NextResponse.json({ 
        error: 'Internal server error',
        details: process.env.NODE_ENV === 'development' ? error.message : undefined,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      }, { status: 500 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import { PROPHET_USER_ID } from '@/lib/constants/system-users';

// Refresh limits by subscription tier (per month)
const REFRESH_LIMITS: Record<string, number> = {
  free: 3,          // 3 refreshes per month
  starter: 10,      // 10 refreshes per month
  pro: 30,          // 30 refreshes per month
  business: 100,    // 100 refreshes per month
  enterprise: -1,   // Unlimited
};

// How many new templates to generate on refresh
const TEMPLATES_TO_GENERATE = 3;

/**
 * GET /api/mobile/templates/refresh
 * Check refresh status and limits for current user
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        templateRefreshCount: true,
        lastTemplateRefresh: true,
        templateRefreshResetAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Get user's subscription tier (from workspace or org)
    const tier = await getUserTier(auth.userId);
    const limit = REFRESH_LIMITS[tier] ?? REFRESH_LIMITS.free;

    // Check if we need to reset the monthly count
    const now = new Date();
    let refreshCount = user.templateRefreshCount;
    let resetAt = user.templateRefreshResetAt;

    if (!resetAt || now > resetAt) {
      // Reset the count - it's a new month
      refreshCount = 0;
      resetAt = getNextResetDate();
      await prisma.user.update({
        where: { id: auth.userId },
        data: {
          templateRefreshCount: 0,
          templateRefreshResetAt: resetAt,
        },
      });
    }

    const remaining = limit === -1 ? -1 : Math.max(0, limit - refreshCount);
    const canRefresh = limit === -1 || remaining > 0;

    return NextResponse.json({
      refreshCount,
      limit,
      remaining,
      canRefresh,
      tier,
      lastRefresh: user.lastTemplateRefresh?.toISOString() || null,
      resetsAt: resetAt?.toISOString() || null,
      isUnlimited: limit === -1,
    });
  } catch (error) {
    console.error('Error checking refresh status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/mobile/templates/refresh
 * Trigger a template refresh for the user
 * Starts async AI generation of new templates
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        templateRefreshCount: true,
        templateRefreshResetAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Get user's subscription tier
    const tier = await getUserTier(auth.userId);
    const limit = REFRESH_LIMITS[tier] ?? REFRESH_LIMITS.free;

    // Check if we need to reset the monthly count
    const now = new Date();
    let refreshCount = user.templateRefreshCount;
    let resetAt = user.templateRefreshResetAt;

    if (!resetAt || now > resetAt) {
      refreshCount = 0;
      resetAt = getNextResetDate();
    }

    // Check if user can refresh
    if (limit !== -1 && refreshCount >= limit) {
      return NextResponse.json({
        error: 'Refresh limit reached',
        limit,
        refreshCount,
        resetsAt: resetAt?.toISOString(),
        upgradeMessage: tier === 'free' 
          ? 'Upgrade to get more template refreshes!' 
          : 'You\'ve used all your refreshes this month.',
      }, { status: 429 });
    }

    // Check if there's already a pending refresh job for this user
    const existingJob = await prisma.backgroundJob.findFirst({
      where: {
        type: 'template_refresh',
        triggeredBy: auth.userId,
        status: { in: ['pending', 'running'] },
      },
    });

    if (existingJob) {
      return NextResponse.json({
        success: true,
        jobId: existingJob.id,
        status: 'in_progress',
        message: 'Template generation already in progress...',
        isAsync: true,
      });
    }

    // Create background job record
    const job = await prisma.backgroundJob.create({
      data: {
        type: 'template_refresh',
        status: 'pending',
        triggeredBy: auth.userId,
        input: {
          templatesToGenerate: TEMPLATES_TO_GENERATE,
          userId: auth.userId,
          tier,
        } as Prisma.InputJsonValue,
      },
    });

    // Update user's refresh count immediately
    await prisma.user.update({
      where: { id: auth.userId },
      data: {
        templateRefreshCount: refreshCount + 1,
        lastTemplateRefresh: now,
        templateRefreshResetAt: resetAt,
      },
    });

    const newRemaining = limit === -1 ? -1 : Math.max(0, limit - (refreshCount + 1));

    // Trigger async generation (don't await - let it run in background)
    generateTemplatesAsync(job.id, TEMPLATES_TO_GENERATE, auth.userId).catch(err => {
      console.error('[TemplateRefresh] Background generation failed:', err);
    });

    return NextResponse.json({
      success: true,
      jobId: job.id,
      status: 'started',
      message: `Generating ${TEMPLATES_TO_GENERATE} new templates...`,
      isAsync: true,
      refreshCount: refreshCount + 1,
      remaining: newRemaining,
      limit,
      tier,
    });
  } catch (error) {
    console.error('Error refreshing templates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * Generate templates asynchronously
 */
async function generateTemplatesAsync(jobId: string, count: number, userId: string) {
  const { generateViralTemplate } = await import('@/lib/templates/rotation');
  
  // Mark job as running
  await prisma.backgroundJob.update({
    where: { id: jobId },
    data: {
      status: 'running',
      startedAt: new Date(),
    },
  });
  
  try {
    const generated: string[] = [];
    
    // Get existing template names to avoid duplicates
    const existingTemplates = await prisma.dynamicTemplate.findMany({
      select: { name: true },
    });
    const existingNames = existingTemplates.map(t => t.name);
    
    const errors: string[] = [];
    const MAX_RETRIES = 3; // Retry each template generation up to 3 times
    
    for (let i = 0; i < count; i++) {
      let template = null;
      let attempt = 0;
      
      // Retry logic for each template
      while (!template && attempt < MAX_RETRIES) {
        attempt++;
        try {
          console.log(`[TemplateRefresh] Generating template ${i + 1}/${count} (attempt ${attempt}/${MAX_RETRIES})...`);
          // Generate a new template
          template = await generateViralTemplate(existingNames);
          
          if (template) {
            console.log(`[TemplateRefresh] Successfully generated template: "${template.name}"`);
            // Add the new name to avoid duplicates in this batch
            existingNames.push(template.name);
            // Save to database
            const saved = await prisma.dynamicTemplate.create({
              data: {
                templateId: `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                name: template.name,
                description: template.description,
                category: template.category,
                icon: template.icon || '✨',
                sfSymbol: template.sfSymbol || 'wand.and.stars',
                viralAngle: template.viralAngle,
                promptsJson: template.prompts as any,
                workflowJson: template.workflow as any,
                isActive: true,
                isBuiltIn: false,
                generatedByAi: true,
                isWorldwide: true,
                activatedAt: new Date(),
                createdByUserId: PROPHET_USER_ID, // Created by The Prophet
              },
            });
            
            generated.push(saved.templateId);
          } else {
            if (attempt < MAX_RETRIES) {
              console.warn(`[TemplateRefresh] Template ${i + 1} attempt ${attempt} returned null, retrying...`);
              // Wait a bit before retry
              await new Promise(resolve => setTimeout(resolve, 1000));
            } else {
              const errorMsg = `Template ${i + 1}: AI generation returned null after ${MAX_RETRIES} attempts (likely invalid JSON or missing required fields)`;
              console.error(`[TemplateRefresh] ${errorMsg}`);
              errors.push(errorMsg);
            }
          }
        } catch (genError) {
          if (attempt < MAX_RETRIES) {
            console.warn(`[TemplateRefresh] Template ${i + 1} attempt ${attempt} failed: ${genError instanceof Error ? genError.message : 'Unknown error'}, retrying...`);
            // Wait a bit before retry
            await new Promise(resolve => setTimeout(resolve, 1000));
          } else {
            const errorMsg = `Template ${i + 1}: ${genError instanceof Error ? genError.message : 'Unknown error'} (after ${MAX_RETRIES} attempts)`;
            console.error(`[TemplateRefresh] Failed to generate template ${i + 1}:`, genError);
            errors.push(errorMsg);
          }
        }
      }
    }
    
    // Log the rotation
    await prisma.templateRotationLog.create({
      data: {
        triggeredBy: userId,
        rotatedOut: [],
        rotatedIn: [],
        generated,
        rotationPercent: 0,
        totalActive: await prisma.dynamicTemplate.count({ where: { isActive: true } }),
      },
    });
    
    // Determine job status based on results
    const allFailed = generated.length === 0 && errors.length === count;
    const partialSuccess = generated.length > 0 && generated.length < count;
    
    if (allFailed) {
      // Mark as failed if no templates were generated at all
      console.error(`[TemplateRefresh] Job ${jobId} failed: Generated 0 templates after ${count} attempts. Errors: ${errors.join('; ')}`);
      await prisma.backgroundJob.update({
        where: { id: jobId },
        data: {
          status: 'failed',
          progress: 100,
          completedAt: new Date(),
          error: `Failed to generate any templates. ${errors.join('; ')}`,
          output: {
            generated,
            count: generated.length,
            message: `Generated 0 new templates`,
            errors,
          } as Prisma.InputJsonValue,
        },
      });
    } else {
      // Complete with warning if partial success
      if (partialSuccess) {
        console.warn(`[TemplateRefresh] Job ${jobId} completed with partial success: Generated ${generated.length}/${count} templates. Errors: ${errors.join('; ')}`);
      } else {
        console.log(`[TemplateRefresh] Job ${jobId} completed successfully: Generated ${generated.length} templates`);
      }
      
      await prisma.backgroundJob.update({
        where: { id: jobId },
        data: {
          status: 'completed',
          progress: 100,
          completedAt: new Date(),
          output: {
            generated,
            count: generated.length,
            message: generated.length > 0 
              ? `Generated ${generated.length} new templates`
              : `Generated 0 new templates${errors.length > 0 ? `. Errors: ${errors.join('; ')}` : ''}`,
            errors: errors.length > 0 ? errors : undefined,
            warning: partialSuccess ? `Only ${generated.length} of ${count} templates generated successfully` : undefined,
          } as Prisma.InputJsonValue,
        },
      });
    }
  } catch (error) {
    console.error('[TemplateRefresh] Job failed:', error);
    await prisma.backgroundJob.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        completedAt: new Date(),
      },
    });
  }
}

/**
 * Get user's subscription tier
 * Priority: system admin (unlimited) > user.subscriptionTier > waitlist bonus > workspace billing > org billing > free
 */
async function getUserTier(userId: string): Promise<string> {
  // First check user-level tier (highest priority)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      subscriptionTier: true,
      isWaitlistUser: true,
      isSystemAdmin: true,
    },
  });

  // System admins get unlimited access to all features
  if (user?.isSystemAdmin) {
    return 'enterprise';
  }

  // User has an explicit subscription tier
  if (user?.subscriptionTier) {
    return user.subscriptionTier.toLowerCase();
  }

  // Waitlist users get "pro" tier as early adopter perk
  if (user?.isWaitlistUser) {
    return 'pro';
  }

  // Check workspace membership for billing plan
  const membership = await prisma.workspaceMembership.findFirst({
    where: { userId },
    include: {
      workspace: {
        select: { billingPlan: true },
      },
    },
  });

  if (membership?.workspace?.billingPlan) {
    return membership.workspace.billingPlan.toLowerCase();
  }

  // Check org membership
  const orgMembership = await prisma.orgMembership.findFirst({
    where: { userId },
    include: {
      organization: {
        select: { billingPlan: true },
      },
    },
  });

  if (orgMembership?.organization?.billingPlan) {
    return orgMembership.organization.billingPlan.toLowerCase();
  }

  return 'free';
}

/**
 * Get the next monthly reset date (first of next month)
 */
function getNextResetDate(): Date {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
  return nextMonth;
}

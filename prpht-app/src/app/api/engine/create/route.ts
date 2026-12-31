/**
 * Unified Prophecy Engine - Create Prophecy API
 * 
 * POST /api/engine/create
 * 
 * Creates a prophecy from a finalized WorkflowPlan.
 * Converts the plan into actual database records.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';
import {
  type WorkflowPlan,
  applyUserInputs,
  isPlanReady,
  generateStepCodeFromPlan,
  getStepType,
} from '@/lib/engine';

interface CreateRequest {
  /** The workflow plan (potentially with user inputs applied) */
  plan: WorkflowPlan;
  
  /** User-provided input values */
  inputs: Record<string, unknown>;
  
  /** Workspace to create in */
  workspaceId: string;
  
  /** Whether to activate immediately */
  activate?: boolean;
}

interface CreateResponse {
  success: boolean;
  
  /** Created prophecy ID */
  prophecyId?: string;
  
  /** Created prophecy name */
  name?: string;
  
  /** Error message if failed */
  error?: string;
}

export async function POST(request: NextRequest): Promise<NextResponse<CreateResponse>> {
  try {
    // Authenticate
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Parse request body
    const body: CreateRequest = await request.json();
    
    if (!body.plan) {
      return NextResponse.json(
        { success: false, error: 'Workflow plan is required' },
        { status: 400 }
      );
    }

    if (!body.workspaceId) {
      return NextResponse.json(
        { success: false, error: 'Workspace ID is required' },
        { status: 400 }
      );
    }

    // Verify user has access to workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        userId: session.user.id,
        workspaceId: body.workspaceId,
      },
    });

    if (!membership) {
      return NextResponse.json(
        { success: false, error: 'Not a member of this workspace' },
        { status: 403 }
      );
    }

    // Apply user inputs to the plan
    let finalPlan = body.plan;
    if (body.inputs && Object.keys(body.inputs).length > 0) {
      finalPlan = applyUserInputs(body.plan, body.inputs);
    }

    // Check if plan is ready (all required inputs filled)
    if (!isPlanReady(finalPlan)) {
      const missingInputs = finalPlan.requiredInputs.map(i => i.label).join(', ');
      return NextResponse.json(
        { success: false, error: `Missing required inputs: ${missingInputs}` },
        { status: 400 }
      );
    }

    // Create prophecy with steps in a transaction
    const prophecy = await prisma.$transaction(async (tx) => {
      // Create the prophecy
      const prophecy = await tx.prophecy.create({
        data: {
          id: randomUUID(),
          name: finalPlan.name,
          description: finalPlan.description,
          status: body.activate ? 'active' : 'draft',
          workspaceId: body.workspaceId,
          createdByUserId: session.user!.id,
        },
      });

      // Create steps
      for (const plannedStep of finalPlan.steps) {
        const stepType = getStepType(plannedStep.stepTypeId);
        
        // Generate code - handles both registry and custom code
        const code = generateStepCodeFromPlan(plannedStep);
        
        // Determine description
        let description = plannedStep.description;
        if (!description && stepType) {
          description = stepType.description;
        }
        if (!description && plannedStep.config.description) {
          description = String(plannedStep.config.description);
        }
        if (!description) {
          description = `${plannedStep.name} step`;
        }

        await tx.prophecyStep.create({
          data: {
            id: randomUUID(),
            prophecyId: prophecy.id,
            stepName: plannedStep.name,
            description,
            code,
            language: plannedStep.language || 'javascript',
            stepOrder: plannedStep.order,
            isEnabled: true,
            // Store the step type and config for future reference
            metadata: JSON.parse(JSON.stringify({
              stepTypeId: plannedStep.stepTypeId,
              config: plannedStep.config,
              category: stepType?.category || 'transform',
              isCustomCode: !!plannedStep.customCode || plannedStep.stepTypeId === 'custom_code',
            })),
          },
        });
      }

      // Create trigger if scheduled or webhook
      if (finalPlan.trigger.type === 'schedule' && finalPlan.trigger.config.cron) {
        // Get the workspace's default environment (first by sort order, usually 'Dev')
        const defaultEnv = await tx.environment.findFirst({
          where: { workspaceId: body.workspaceId },
          orderBy: { sortOrder: 'asc' },
        });
        
        if (defaultEnv) {
          await tx.prophecyTrigger.create({
            data: {
              id: randomUUID(),
              prophecyId: prophecy.id,
              workspaceId: body.workspaceId,
              environmentId: defaultEnv.id,
              triggerType: 'schedule',
              isEnabled: body.activate ?? false,
              cronExpression: finalPlan.trigger.config.cron,
              timezone: 'UTC',
            },
          });
        }
      } else if (finalPlan.trigger.type === 'webhook') {
        // Get the workspace's default environment
        const defaultEnv = await tx.environment.findFirst({
          where: { workspaceId: body.workspaceId },
          orderBy: { sortOrder: 'asc' },
        });
        
        if (defaultEnv) {
          await tx.prophecyTrigger.create({
            data: {
              id: randomUUID(),
              prophecyId: prophecy.id,
              workspaceId: body.workspaceId,
              environmentId: defaultEnv.id,
              triggerType: 'webhook',
              isEnabled: body.activate ?? false,
              webhookPath: finalPlan.trigger.config.webhookPath || `webhook-${prophecy.id.slice(0, 8)}`,
            },
          });
        }
      }

      return prophecy;
    });

    return NextResponse.json({
      success: true,
      prophecyId: prophecy.id,
      name: prophecy.name,
    });

  } catch (error) {
    console.error('[Create Prophecy API] Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Internal server error' 
      },
      { status: 500 }
    );
  }
}


/**
 * Unified Prophecy Engine - Step Registry API
 * 
 * GET /api/engine/steps
 * 
 * Returns the available step types from the step registry.
 * Used by mobile/desktop to show available step types.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import {
  STEP_REGISTRY,
  getStepsByCategory,
  searchStepTypes,
  type StepTypeSchema,
  type StepCategory,
} from '@/lib/engine';

interface StepsResponse {
  success: boolean;
  
  /** All available step types */
  steps?: StepTypeSummary[];
  
  /** Steps grouped by category */
  byCategory?: Record<StepCategory, StepTypeSummary[]>;
  
  /** Available categories */
  categories?: StepCategory[];
  
  /** Error message if failed */
  error?: string;
}

/** Simplified step type info for API response */
interface StepTypeSummary {
  id: string;
  name: string;
  description: string;
  category: StepCategory;
  icon: string;
  sfSymbol?: string;
  hasDefaults: boolean;
  requiresIntegration?: string;
  tags?: string[];
  
  /** Number of required inputs (without defaults) */
  requiredInputCount: number;
  
  /** Input IDs that are required */
  requiredInputs: string[];
}

/**
 * GET /api/engine/steps
 * Query params:
 *   - category: filter by category
 *   - search: search by name/description/tags
 *   - full: include full schema (inputs/outputs/code)
 */
export async function GET(request: NextRequest): Promise<NextResponse<StepsResponse>> {
  try {
    // Optional auth - allow public access to step registry
    const session = await getSession(request);
    
    // Parse query params
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category') as StepCategory | null;
    const search = searchParams.get('search');
    const full = searchParams.get('full') === 'true';

    let steps: StepTypeSchema[] = [...STEP_REGISTRY];

    // Filter by category
    if (category) {
      steps = getStepsByCategory(category);
    }

    // Search
    if (search) {
      steps = searchStepTypes(search);
    }

    // Convert to summary format (unless full schema requested)
    const stepSummaries: StepTypeSummary[] = steps.map(step => {
      const requiredInputs = step.inputs.filter(
        input => input.required && input.default === undefined
      );

      return {
        id: step.id,
        name: step.name,
        description: step.description,
        category: step.category,
        icon: step.icon,
        sfSymbol: step.sfSymbol,
        hasDefaults: step.hasDefaults,
        requiresIntegration: step.requiresIntegration,
        tags: step.tags,
        requiredInputCount: requiredInputs.length,
        requiredInputs: requiredInputs.map(i => i.id),
      };
    });

    // Group by category
    const categories: StepCategory[] = ['data', 'transform', 'notify', 'integrate', 'logic', 'ai'];
    const byCategory: Record<StepCategory, StepTypeSummary[]> = {
      data: [],
      transform: [],
      notify: [],
      integrate: [],
      logic: [],
      ai: [],
    };

    for (const step of stepSummaries) {
      byCategory[step.category].push(step);
    }

    return NextResponse.json({
      success: true,
      steps: stepSummaries,
      byCategory,
      categories,
    });

  } catch (error) {
    console.error('[Steps API] Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Internal server error' 
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/engine/steps/[id]
 * Returns full schema for a specific step type
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const { stepId } = body;

    if (!stepId) {
      return NextResponse.json(
        { success: false, error: 'Step ID is required' },
        { status: 400 }
      );
    }

    const step = STEP_REGISTRY.find(s => s.id === stepId);
    
    if (!step) {
      return NextResponse.json(
        { success: false, error: `Step type not found: ${stepId}` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      step,
    });

  } catch (error) {
    console.error('[Steps API] Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Internal server error' 
      },
      { status: 500 }
    );
  }
}

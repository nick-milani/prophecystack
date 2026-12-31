/**
 * Unified Prophecy Engine - Architect API
 * 
 * POST /api/engine/architect
 * 
 * Generates a WorkflowPlan from natural language request.
 * Used by both mobile and desktop to create prophecies.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import Anthropic from '@anthropic-ai/sdk';
import {
  generateWorkflowPlan,
  generateFormConfig,
  serializeFormConfig,
  generateQuickConfigs,
  type WorkflowPlan,
  type ArchitectOptions,
} from '@/lib/engine';

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

interface ArchitectRequest {
  /** Natural language request from user */
  request: string;
  
  /** Optional: response to clarification question */
  clarificationResponse?: {
    optionId: string;
  };
  
  /** Optional: previous plan being refined */
  previousPlan?: WorkflowPlan;
}

interface ArchitectResponse {
  success: boolean;
  
  /** The generated workflow plan */
  plan?: WorkflowPlan;
  
  /** Serialized form config for mobile rendering */
  form?: ReturnType<typeof serializeFormConfig>;
  
  /** Quick configuration options */
  quickConfigs?: ReturnType<typeof generateQuickConfigs>;
  
  /** Error message if failed */
  error?: string;
}

export async function POST(request: NextRequest): Promise<NextResponse<ArchitectResponse>> {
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
    const body: ArchitectRequest = await request.json();
    
    if (!body.request || typeof body.request !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Request text is required' },
        { status: 400 }
      );
    }

    // Build architect options
    const options: ArchitectOptions = {
      request: body.request,
      context: {
        userId: session.user.id,
        userEmail: session.user.email || undefined,
      },
      clarificationResponse: body.clarificationResponse,
      previousPlan: body.previousPlan,
    };

    // AI generate function using Claude
    const aiGenerate = async (prompt: string, systemPrompt: string): Promise<string> => {
      const response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: systemPrompt,
        messages: [
          { role: 'user', content: prompt }
        ],
      });

      // Extract text from response
      const textBlock = response.content.find(block => block.type === 'text');
      if (!textBlock || textBlock.type !== 'text') {
        throw new Error('No text response from AI');
      }
      
      return textBlock.text;
    };

    // Generate workflow plan
    const result = await generateWorkflowPlan(options, aiGenerate);

    if (!result.success || !result.plan) {
      return NextResponse.json(
        { success: false, error: result.error || 'Failed to generate workflow plan' },
        { status: 400 }
      );
    }

    // Generate form config for mobile
    const formConfig = generateFormConfig(result.plan);
    const serializedForm = serializeFormConfig(formConfig);
    
    // Generate quick configs
    const quickConfigs = generateQuickConfigs(result.plan);

    return NextResponse.json({
      success: true,
      plan: result.plan,
      form: serializedForm,
      quickConfigs,
    });

  } catch (error) {
    console.error('[Architect API] Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Internal server error' 
      },
      { status: 500 }
    );
  }
}

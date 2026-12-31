import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';
import { createClaudeOrchestrator } from '@/lib/ai/claude-sdk/orchestrator/claude-orchestrator';
import { ToolExecutorContext } from '@/lib/ai/tool-executor';
import { SystemContext } from '@/lib/ai/claude-sdk/agents/types';

const agentRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  conversationId: z.string().optional(),
  context: z.object({
    prophecyId: z.string().optional(),
    prophecyName: z.string().optional(),
  }).optional(),
});

/**
 * POST /api/mobile/agent
 * 
 * Mobile agent endpoint that uses the SAME Claude orchestrator and agents as desktop.
 * This ensures mobile prophecies are created with the same quality and capabilities.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { message, conversationId, context } = agentRequestSchema.parse(body);

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      include: { 
        workspace: true,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 400 });
    }

    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { email: true },
    });

    const workspaceId = membership.workspaceId;
    const workspaceName = membership.workspace.name;
    const userEmail = user?.email || '';
    const userName = userEmail.split('@')[0];

    // Get or create agent persona
    const agentPersona = await prisma.agentPersona.findUnique({
      where: { key: 'prpht_mascot' },
    });

    if (!agentPersona) {
      return NextResponse.json(
        { error: 'Agent persona not found' },
        { status: 500 }
      );
    }

    // Get or create conversation
    let conversation = conversationId 
      ? await prisma.aIConversation.findUnique({
          where: { id: conversationId },
          include: { messages: { orderBy: { createdAt: 'asc' }, take: 10 } },
        })
      : null;

    if (!conversation) {
      conversation = await prisma.aIConversation.create({
        data: {
          id: crypto.randomUUID(),
          userId: auth.userId,
          workspaceId,
          agentPersonaId: agentPersona.id,
          contextType: context?.prophecyId ? 'prophecy_edit' : 'mobile_creation',
          contextRef: context?.prophecyId || null,
          initiatedBy: 'user',
          updatedAt: new Date(),
        },
        include: { messages: true },
      });
    }

    // Save user message
    await prisma.aIMessage.create({
      data: {
        id: crypto.randomUUID(),
        conversationId: conversation.id,
        role: 'user',
        content: message,
      },
    });

    // Build system context
    const systemContext: SystemContext = {
      userName,
      workspaceName,
      workspaceId,
      prophecyId: context?.prophecyId,
      prophecyName: context?.prophecyName,
      // Mobile flag - enables prompt confirmation flow in architect agent
      isMobile: true,
    };

    // Create tool executor context
    const executorContext: ToolExecutorContext = {
      userId: auth.userId,
      workspaceId,
      prophecyId: context?.prophecyId,
    };

    // Create Claude orchestrator - SAME as desktop!
    const orchestrator = createClaudeOrchestrator(
      process.env.ANTHROPIC_API_KEY!,
      executorContext
    );

    // Build conversation state from history
    const conversationState = orchestrator.createInitialState(
      conversation.id,
      auth.userId,
      workspaceId,
      systemContext
    );

    // Add previous messages to state
    for (const msg of conversation.messages) {
      conversationState.messages.push({
        id: msg.id,
        role: msg.role as 'user' | 'assistant',
        content: msg.content,
        timestamp: msg.createdAt,
      });
    }

    // Execute the orchestrator with the same agent system as desktop
    const result = await orchestrator.execute(
      conversationState,
      message,
      undefined // No progress callback for HTTP response
    );

    // Save assistant response
    await prisma.aIMessage.create({
      data: {
        id: crypto.randomUUID(),
        conversationId: conversation.id,
        role: 'assistant',
        content: result.response,
      },
    });

    // Update conversation
    await prisma.aIConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    // Extract created prophecy info if any
    let createdProphecy = null;
    if (result.toolResults) {
      const createResult = result.toolResults.find(
        tr => tr.name === 'create_prophecy' && !tr.error
      );
      if (createResult) {
        try {
          const parsed = typeof createResult.result === 'string' 
            ? JSON.parse(createResult.result) 
            : createResult.result;
          createdProphecy = {
            id: parsed.id,
            name: parsed.name,
            description: parsed.description,
          };
        } catch {}
      }
    }

    // Return mobile-friendly response
    return NextResponse.json({
      conversationId: conversation.id,
      response: result.response,
      agentType: result.agentType,
      createdProphecy,
      suggestedActions: result.suggestedActions,
      needsUserInput: result.state?.needsUserInput ?? false,
    });
  } catch (error) {
    console.error('Error in mobile agent:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request format' },
        { status: 400 }
      );
    }
    
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: `Agent error: ${message}` }, { status: 500 });
  }
}


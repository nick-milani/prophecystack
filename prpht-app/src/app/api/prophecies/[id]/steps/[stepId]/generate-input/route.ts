import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import Anthropic from '@anthropic-ai/sdk';

// Use Claude Opus for high-quality sample data generation
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

/**
 * POST /api/prophecies/[id]/steps/[stepId]/generate-input
 * 
 * Uses Claude Opus to generate sample input data for a step based on the step's code and context.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; stepId: string }> }
) {
  const session = await getSession(request);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: prophecyId, stepId } = await params;

  try {
    // Get the prophecy and its steps
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
        triggers: {
          select: { triggerType: true, eventSource: true, eventTypes: true },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Find the target step and the previous step
    const steps = prophecy.steps;
    const targetStepIndex = steps.findIndex(s => s.id === stepId);
    
    if (targetStepIndex === -1) {
      return NextResponse.json({ error: 'Step not found' }, { status: 404 });
    }

    const targetStep = steps[targetStepIndex];
    const previousStep = targetStepIndex > 0 ? steps[targetStepIndex - 1] : null;

    // Build context about triggers for first step
    const triggerContext = prophecy.triggers.length > 0
      ? prophecy.triggers.map(t => 
          `- Type: ${t.triggerType}${t.eventSource ? `, Source: ${t.eventSource}` : ''}${t.eventTypes ? `, Events: ${(t.eventTypes as string[]).join(', ')}` : ''}`
        ).join('\n')
      : 'No triggers configured (manual trigger)';

    // If this is the first step, generate trigger/input data
    if (!previousStep) {
      const prompt = `You are helping generate sample input data for testing a prophecy step.

This is the FIRST step in the prophecy "${prophecy.name}", so it receives trigger data (like a webhook payload or scheduled event data).

TRIGGER CONFIGURATION:
${triggerContext}

STEP CODE:
\`\`\`${targetStep.language}
${targetStep.code}
\`\`\`

Step name: "${targetStep.stepName}"
${targetStep.description ? `Description: "${targetStep.description}"` : ''}

Analyze:
1. The trigger type (webhook from Stripe? GitHub? Slack? Scheduled event?)
2. What input data this step expects (look for variables like \`input\`, \`trigger\`, \`event\`, \`data\`, \`getStepData('trigger')\`, etc.)
3. Generate a realistic sample JSON payload

For STRIPE webhooks, generate a realistic Stripe event payload like:
{
  "type": "customer.subscription.created",
  "data": {
    "object": {
      "id": "sub_1234567890",
      "customer": "cus_ABC123XYZ",
      "status": "active",
      "current_period_start": 1703289600,
      "current_period_end": 1705968000,
      "plan": {
        "id": "price_standard_monthly",
        "product": "prod_enterprise",
        "amount": 4900,
        "currency": "usd",
        "interval": "month"
      },
      "customer_email": "sarah.johnson@techstartup.io",
      "customer_name": "Sarah Johnson"
    }
  }
}

IMPORTANT:
- Return ONLY valid JSON, no explanation or markdown code fences
- Make the data realistic (real-looking emails, IDs, amounts, timestamps)
- Include all fields the code seems to expect
- Use appropriate data types (strings, numbers, booleans, arrays, objects)`;

      const response = await anthropic.messages.create({
        model: 'claude-opus-4-5-20251101',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      });

      const responseText = response.content[0].type === 'text' 
        ? response.content[0].text.trim() 
        : '';
      
      // Try to parse the JSON
      let sampleInput: Record<string, unknown>;
      try {
        // Remove markdown code fences if present
        const jsonStr = responseText.replace(/^```json?\n?/i, '').replace(/\n?```$/i, '').trim();
        sampleInput = JSON.parse(jsonStr);
      } catch {
        // If parsing fails, return a basic Stripe-like object
        sampleInput = { 
          type: 'customer.subscription.created',
          data: {
            object: {
              id: 'sub_' + Math.random().toString(36).substring(2, 15),
              customer: 'cus_' + Math.random().toString(36).substring(2, 12).toUpperCase(),
              status: 'active',
              customer_email: 'test@example.com',
            }
          }
        };
      }

      return NextResponse.json({ sampleInput });
    }

    // For subsequent steps, analyze the previous step to generate expected output
    const prompt = `You are helping generate sample input data for testing a prophecy step.

This step receives data from the PREVIOUS step in the prophecy "${prophecy.name}".

PREVIOUS STEP (provides input to current step):
Name: "${previousStep.stepName}"
${previousStep.description ? `Description: "${previousStep.description}"` : ''}
Code:
\`\`\`${previousStep.language}
${previousStep.code}
\`\`\`

CURRENT STEP (needs sample input):
Name: "${targetStep.stepName}"
${targetStep.description ? `Description: "${targetStep.description}"` : ''}
Code:
\`\`\`${targetStep.language}
${targetStep.code}
\`\`\`

Analyze what the previous step would OUTPUT (look for return statements, data transformations, API calls, etc.) and what the current step EXPECTS as input via \`getStepData('${previousStep.stepName}')\`.

Generate a realistic sample JSON object that represents what the previous step would pass to the current step.

IMPORTANT:
- Return ONLY valid JSON, no explanation or markdown code fences
- Make the data realistic (real-looking emails, IDs, amounts, etc.)
- Match the structure the current step expects to receive
- If the previous step calls an API (like Stripe), imagine what that API would return
- Use appropriate data types (strings, numbers, booleans, arrays, objects)`;

    const response = await anthropic.messages.create({
      model: 'claude-opus-4-5-20251101',
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }],
    });

    const responseText = response.content[0].type === 'text' 
      ? response.content[0].text.trim() 
      : '';
    
    // Try to parse the JSON
    let sampleInput: Record<string, unknown>;
    try {
      // Remove markdown code fences if present
      const jsonStr = responseText.replace(/^```json?\n?/i, '').replace(/\n?```$/i, '').trim();
      sampleInput = JSON.parse(jsonStr);
    } catch {
      // If parsing fails, return a basic object based on previous step name
      sampleInput = { 
        previousStep: previousStep.stepName,
        data: { id: 'sample_id', status: 'success' },
        timestamp: new Date().toISOString(),
      };
    }

    return NextResponse.json({ sampleInput });

  } catch (error) {
    console.error('Failed to generate sample input:', error);
    return NextResponse.json(
      { error: 'Failed to generate sample input' },
      { status: 500 }
    );
  }
}

/**
 * Schema Inference
 * 
 * Infers output schema from step prompts and descriptions.
 * This allows us to know what fields will exist at creation time.
 */

import type { ProphecyOutputSchema, OutputFieldDeclaration } from '../types/output-schema';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

interface StepInfo {
  stepName: string;
  description?: string;
  code?: string;
  language?: string;
}

/**
 * Infer output schema from prophecy steps
 */
export async function inferOutputSchema(
  prophecyName: string,
  prophecyDescription: string,
  steps: StepInfo[]
): Promise<ProphecyOutputSchema> {
  // Build context about steps
  const stepsContext = steps.map((step, index) => {
    let stepInfo = `Step ${index + 1}: ${step.stepName}`;
    if (step.description) {
      stepInfo += `\n  Description: ${step.description}`;
    }
    if (step.code) {
      stepInfo += `\n  Language: ${step.language || 'javascript'}`;
      // Include first 500 chars of code for context
      const codePreview = step.code.substring(0, 500);
      stepInfo += `\n  Code preview: ${codePreview}${step.code.length > 500 ? '...' : ''}`;
    }
    return stepInfo;
  }).join('\n\n');

  const prompt = `You are analyzing a prophecy to infer its output schema.

PROPHECY:
Name: ${prophecyName}
Description: ${prophecyDescription}

STEPS:
${stepsContext}

Based on the prophecy description and step information, infer what output fields this prophecy will produce.

Consider:
1. What data does each step fetch or generate?
2. What fields are mentioned in step descriptions?
3. What does the final output structure look like?
4. Are there arrays of items? What fields do items have?

Return a JSON object with this structure:
{
  "fields": [
    {
      "key": "fieldName",
      "type": "string" | "number" | "boolean" | "array" | "object",
      "description": "Human-readable description",
      "optional": false,
      "itemSchema": { "field": "string" | "number" | "boolean" | "string?" | "number?" }  // Only for arrays
    }
  ]
}

Guidelines:
- Use descriptive field names (headline, title, summary, items, results, etc.)
- For arrays, include itemSchema with common item fields
- Mark fields as optional: true if they might not always be present
- Be conservative - only include fields you're confident about
- For arrays, itemSchema keys should be field names, values should be types (use "string?" for optional string fields)

Return ONLY valid JSON, no markdown or explanation.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const content = response.content[0];
    if (content.type !== 'text') {
      throw new Error('Unexpected response type from Claude');
    }

    // Extract JSON from response (might have markdown code fences)
    let jsonText = content.text.trim();
    
    // Remove markdown code fences if present
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }

    const parsed = JSON.parse(jsonText) as { fields: OutputFieldDeclaration[] };

    // Validate and normalize
    const schema: ProphecyOutputSchema = {
      version: 1,
      fields: parsed.fields.map(field => ({
        key: field.key,
        type: field.type,
        description: field.description,
        optional: field.optional ?? false,
        itemSchema: field.itemSchema,
      })),
    };

    return schema;
  } catch (error) {
    console.error('[Schema Inference] Error:', error);
    
    // Fallback: return minimal schema based on common patterns
    return {
      version: 1,
      fields: [
        {
          key: 'headline',
          type: 'string',
          description: 'Main title or headline',
          optional: true,
        },
        {
          key: 'summary',
          type: 'string',
          description: 'Summary or description',
          optional: true,
        },
      ],
    };
  }
}

/**
 * Infer schema from a single step (for incremental updates)
 */
export async function inferSchemaFromStep(
  stepName: string,
  stepDescription?: string,
  stepCode?: string
): Promise<OutputFieldDeclaration[]> {
  const prompt = `Analyze this prophecy step and infer what output fields it produces.

Step: ${stepName}
${stepDescription ? `Description: ${stepDescription}` : ''}
${stepCode ? `Code:\n\`\`\`\n${stepCode.substring(0, 1000)}\n\`\`\`` : ''}

Return a JSON array of field declarations:
[
  {
    "key": "fieldName",
    "type": "string" | "number" | "boolean" | "array" | "object",
    "description": "Description",
    "optional": false,
    "itemSchema": { "field": "string" }  // Only for arrays
  }
]

Return ONLY valid JSON array, no markdown.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 1000,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const content = response.content[0];
    if (content.type !== 'text') {
      throw new Error('Unexpected response type');
    }

    let jsonText = content.text.trim();
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }

    const fields = JSON.parse(jsonText) as OutputFieldDeclaration[];
    return fields;
  } catch (error) {
    console.error('[Schema Inference] Error from step:', error);
    return [];
  }
}

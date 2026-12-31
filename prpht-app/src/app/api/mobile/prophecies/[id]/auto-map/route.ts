/**
 * POST /api/mobile/prophecies/:id/auto-map
 *
 * Mobile version of auto-map endpoint (uses token auth instead of session)
 * Auto-generate output mapping based on available fields using AI analysis
 */

import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth-mobile';
import { prisma } from '@/lib/db/prisma';
import { analyzeSchemaForStyle } from '@/lib/ai/field-analyzer-v2';
import type { AvailableField } from '@/lib/types/output-mapping';
import type { ProphecyOutputSchema } from '@/lib/types/output-schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: prophecyId } = await params;
    
    // Verify auth
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.substring(7);
    const payload = await verifyAccessToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const userId = payload.sub;

    // Fetch prophecy with steps, latest run, and schema
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      select: {
        id: true,
        name: true,
        description: true,
        outputStyle: true,
        outputSchemaJson: true,
        steps: {
          orderBy: { stepOrder: 'asc' },
          select: {
            id: true,
            stepName: true,
            stepOrder: true,
            description: true,
          },
        },
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
          include: {
            steps: {
              orderBy: { stepOrder: 'asc' },
              select: {
                id: true,
                stepName: true,
                outputData: true,
              },
            },
          },
        },
        workspace: {
          include: {
            memberships: {
              where: { userId },
            },
          },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Verify user has access
    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Extract available fields (same logic as available-fields endpoint)
    const availableFields: AvailableField[] = [];
    const latestRun = prophecy.runs[0];

    // Process each step
    for (const step of prophecy.steps) {
      const runStep = latestRun?.steps.find(rs => rs.stepName === step.stepName);
      const outputData = runStep?.outputData as Record<string, unknown> | null;

      if (outputData) {
        const extractedFields = extractFieldsFromOutput(
          outputData,
          step.id,
          step.stepName,
          ''
        );
        availableFields.push(...extractedFields);
      } else {
        availableFields.push({
          id: `${step.id}-output`,
          source: 'step',
          stepId: step.id,
          stepName: step.stepName,
          fieldPath: 'output',
          fieldType: 'object',
          label: `${step.stepName} Output`,
          description: 'Full output from this step',
        });
      }
    }

    // Add common _display fields
    if (latestRun) {
      const outputs = latestRun.steps
        .map(s => s.outputData as Record<string, unknown> | null)
        .filter(Boolean);

      for (const output of outputs) {
        if (output && typeof output === 'object' && '_display' in output) {
          const display = output._display as Record<string, unknown>;
          const displayFields = extractFieldsFromOutput(
            display,
            'display',
            '_display',
            '_display.'
          );
          for (const field of displayFields) {
            if (!availableFields.some(f => f.fieldPath === field.fieldPath)) {
              availableFields.push(field);
            }
          }
        }
      }
    }

    if (availableFields.length === 0) {
      return NextResponse.json(
        { error: 'No fields available. Run your prophecy at least once to detect available output fields.' },
        { status: 400 }
      );
    }

    // Check if schema is available (v2 only)
    const schema = prophecy.outputSchemaJson as ProphecyOutputSchema | null;

    if (!schema || schema.version !== 1) {
      return NextResponse.json(
        { error: 'Schema not available. Please generate schema first or run prophecy to detect fields.' },
        { status: 400 }
      );
    }

    // Use v2 analysis
    const analysis = analyzeSchemaForStyle(schema, availableFields);
    
    return NextResponse.json({
      success: true,
      mapping: analysis.suggestedMapping,
      suggestedStyle: analysis.suggestedStyle,
      confidence: analysis.confidence,
      reasoning: analysis.reasoning,
      alternativeStyles: analysis.alternativeStyles,
    });
  } catch (error) {
    console.error('[mobile/auto-map] Error:', error);
    return NextResponse.json(
      { error: 'Failed to auto-map fields' },
      { status: 500 }
    );
  }
}

/**
 * Recursively extract fields from an output object
 */
function extractFieldsFromOutput(
  obj: Record<string, unknown>,
  stepId: string,
  stepName: string,
  pathPrefix: string,
  depth = 0
): AvailableField[] {
  if (depth > 3) return [];

  const fields: AvailableField[] = [];

  for (const [key, value] of Object.entries(obj)) {
    if (key.startsWith('__') || key === 'error' || key === 'stack') continue;

    const fieldPath = pathPrefix ? `${pathPrefix}${key}` : key;
    const fieldType = getFieldType(value);

    const label = key
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .trim()
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');

    fields.push({
      id: `${stepId}-${fieldPath}`,
      source: 'step',
      stepId,
      stepName,
      fieldPath,
      fieldType,
      sampleValue: getSampleValue(value),
      label,
      description: describeField(key, value),
    });

    if (fieldType === 'object' && value && typeof value === 'object' && !Array.isArray(value)) {
      const nestedFields = extractFieldsFromOutput(
        value as Record<string, unknown>,
        stepId,
        stepName,
        `${fieldPath}.`,
        depth + 1
      );
      fields.push(...nestedFields);
    }

    if (fieldType === 'array' && Array.isArray(value) && value.length > 0) {
      const firstItem = value[0];
      if (firstItem && typeof firstItem === 'object') {
        const itemFields = extractFieldsFromOutput(
          firstItem as Record<string, unknown>,
          stepId,
          stepName,
          `${fieldPath}[].`,
          depth + 1
        );
        fields.push(...itemFields);
      }
    }
  }

  return fields;
}

function getFieldType(value: unknown): AvailableField['fieldType'] {
  if (value === null || value === undefined) return 'string';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'string';
}

function getSampleValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    return value.length > 50 ? value.substring(0, 50) + '...' : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return `[${value.length} items]`;
  if (typeof value === 'object') return '{...}';
  return String(value);
}

function describeField(key: string, value: unknown): string {
  const k = key.toLowerCase();

  if (k.includes('headline') || k.includes('title')) return 'Main title or headline';
  if (k.includes('preview') || k.includes('summary')) return 'Short preview text';
  if (k.includes('content') || k.includes('body')) return 'Full content text';
  if (k.includes('image') || k.includes('photo') || k.includes('url')) return 'Image URL';
  if (k.includes('icon') || k.includes('emoji')) return 'Icon or emoji';
  if (k.includes('label') || k.includes('name')) return 'Display label';
  if (k.includes('value') || k.includes('amount')) return 'Numeric or text value';
  if (k.includes('trend') || k.includes('direction')) return 'Trend indicator (up/down)';
  if (k.includes('items') || k.includes('list') || k.includes('results')) {
    if (Array.isArray(value)) return `Array of ${value.length} items`;
  }

  return '';
}

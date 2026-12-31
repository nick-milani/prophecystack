/**
 * GET /api/mobile/prophecies/:id/available-fields
 *
 * Returns available fields for output mapping based on:
 * 1. Prophecy step definitions (what fields steps are expected to output)
 * 2. Latest run data (actual field values from most recent execution)
 * 3. Current output mapping (if any)
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { verifyAccessToken } from '@/lib/auth-mobile';
import type { AvailableField } from '@/lib/types/output-mapping';
import type { OutputMappingV2 } from '@/lib/types/output-mapping-v2';
import type { OutputStyle } from '@/lib/types/output-mapping';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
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

    // Fetch prophecy with steps and latest run
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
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
              where: { userId: payload.sub },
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

    // Extract available fields
    const availableFields: AvailableField[] = [];
    const latestRun = prophecy.runs[0];

    // Process each step
    for (const step of prophecy.steps) {
      // Find corresponding run step output (if run exists)
      const runStep = latestRun?.steps.find(rs => rs.stepName === step.stepName);
      const outputData = runStep?.outputData as Record<string, unknown> | null;

      if (outputData) {
        // Extract fields from actual run output
        const extractedFields = extractFieldsFromOutput(
          outputData,
          step.id,
          step.stepName,
          ''
        );
        availableFields.push(...extractedFields);
      } else {
        // No run data yet - add placeholder fields based on common patterns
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

    // Add common _display fields that steps typically return
    if (latestRun) {
      const outputs = latestRun.steps
        .map(s => s.outputData as Record<string, unknown> | null)
        .filter(Boolean);

      // Look for _display objects
      for (const output of outputs) {
        if (output && typeof output === 'object' && '_display' in output) {
          const display = output._display as Record<string, unknown>;
          const displayFields = extractFieldsFromOutput(
            display,
            'display',
            '_display',
            '_display.'
          );
          // Deduplicate by fieldPath
          for (const field of displayFields) {
            if (!availableFields.some(f => f.fieldPath === field.fieldPath)) {
              availableFields.push(field);
            }
          }
        }
      }
    }

    // Get current mapping if exists, or auto-generate from run data
    let currentMapping = prophecy.outputMappingJson as OutputMappingV2 | null;

    // Auto-generate default mapping if none exists but we have run data
    if (!currentMapping && latestRun) {
      currentMapping = generateDefaultMapping(availableFields, prophecy.outputStyle || 'text');
      console.log('[available-fields] Auto-generated default mapping:', JSON.stringify(currentMapping, null, 2));
    }

    console.log('[available-fields] Returning response:');
    console.log('[available-fields] - prophecyId:', prophecyId);
    console.log('[available-fields] - availableFields count:', availableFields.length);
    console.log('[available-fields] - currentMapping:', currentMapping ? 'present' : 'null');
    console.log('[available-fields] - currentStyle:', prophecy.outputStyle || 'text');
    console.log('[available-fields] - hasRunData:', !!latestRun);

    return NextResponse.json({
      prophecyId,
      availableFields,
      currentMapping,
      currentStyle: prophecy.outputStyle || 'text',
      hasRunData: !!latestRun,
    });
  } catch (error) {
    console.error('[available-fields] Error:', error);
    return NextResponse.json(
      { error: 'Failed to get available fields' },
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
  if (depth > 3) return []; // Limit recursion depth

  const fields: AvailableField[] = [];

  for (const [key, value] of Object.entries(obj)) {
    // Skip internal/private keys
    if (key.startsWith('__') || key === 'error' || key === 'stack') continue;

    const fieldPath = pathPrefix ? `${pathPrefix}${key}` : key;
    const fieldType = getFieldType(value);

    // Create human-friendly label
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

    // Recurse into objects (but not arrays)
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

    // For arrays, describe the item structure
    if (fieldType === 'array' && Array.isArray(value) && value.length > 0) {
      const firstItem = value[0];
      if (firstItem && typeof firstItem === 'object') {
        // Add array item fields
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
    // Truncate long strings
    return value.length > 50 ? value.substring(0, 50) + '...' : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return `[${value.length} items]`;
  if (typeof value === 'object') return '{...}';
  return String(value);
}

function describeField(key: string, value: unknown): string {
  const k = key.toLowerCase();

  // Common field descriptions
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

/**
 * Generate a default output mapping based on available fields (v2 template format)
 * Maps common _display fields to their corresponding slots
 */
function generateDefaultMapping(availableFields: AvailableField[], outputStyle: string): OutputMappingV2 {
  const mapping: OutputMappingV2 = {
    version: 2,
    style: outputStyle as OutputStyle,
  };

  // Helper to find a field by path pattern
  const findField = (patterns: string[]): AvailableField | undefined => {
    for (const pattern of patterns) {
      const field = availableFields.find(f =>
        f.fieldPath.toLowerCase().includes(pattern.toLowerCase())
      );
      if (field) return field;
    }
    return undefined;
  };

  // Map headline - look for _display.headline, headline, title
  const headlineField = findField(['_display.headline', 'headline', 'title']);
  if (headlineField) {
    mapping.headline = `{{${headlineField.fieldPath}}}`;
  }

  // Map preview - look for _display.preview, preview, summary, description
  const previewField = findField(['_display.preview', 'preview', 'summary', 'description']);
  if (previewField) {
    mapping.preview = `{{${previewField.fieldPath}}}`;
  }

  // Map fullContent - look for _display.fullContent, fullContent, content, body
  const fullContentField = findField(['_display.fullContent', 'fullContent', 'content', 'body']);
  if (fullContentField) {
    mapping.fullContent = `{{${fullContentField.fieldPath}}}`;
  }

  // Map images - look for _display.images, images, image, photos
  const imagesField = findField(['_display.images', 'images', 'image', 'photos']);
  if (imagesField && imagesField.fieldType === 'array') {
    // Extract array name (remove []. if present)
    const arrayName = imagesField.fieldPath.replace(/\[\].*$/, '');
    mapping.imagesSource = arrayName;
  }

  // For list/carousel/cards styles, try to map items
  if (['carousel', 'list', 'cards', 'grid', 'summary'].includes(outputStyle)) {
    const itemsField = findField(['_display.items', 'items', 'results', 'list']);
    if (itemsField && itemsField.fieldType === 'array') {
      const basePath = itemsField.fieldPath.replace(/\[\].*$/, ''); // Remove []. suffix
      mapping.itemsSource = basePath;
      
      // Look for item sub-fields
      const labelField = availableFields.find(f => 
        f.fieldPath.startsWith(`${itemsField.fieldPath}[].`) && 
        (f.fieldPath.includes('label') || f.fieldPath.includes('name') || f.fieldPath.includes('title'))
      );
      const sublabelField = availableFields.find(f => 
        f.fieldPath.startsWith(`${itemsField.fieldPath}[].`) && 
        (f.fieldPath.includes('sublabel') || f.fieldPath.includes('description') || f.fieldPath.includes('subtitle'))
      );
      const iconField = availableFields.find(f => 
        f.fieldPath.startsWith(`${itemsField.fieldPath}[].`) && 
        f.fieldPath.includes('icon')
      );
      const emojiField = availableFields.find(f => 
        f.fieldPath.startsWith(`${itemsField.fieldPath}[].`) && 
        f.fieldPath.includes('emoji')
      );
      const imageField = availableFields.find(f => 
        f.fieldPath.startsWith(`${itemsField.fieldPath}[].`) && 
        (f.fieldPath.includes('image') || f.fieldPath.includes('imageUrl'))
      );

      if (labelField) {
        // Extract field name from path like "items[].label" -> "label"
        const fieldName = labelField.fieldPath.replace(`${itemsField.fieldPath}[].`, '');
        mapping.itemLabel = `{{${fieldName}}}`;
      }
      if (sublabelField) {
        const fieldName = sublabelField.fieldPath.replace(`${itemsField.fieldPath}[].`, '');
        mapping.itemSublabel = `{{${fieldName}}}`;
      }
      if (iconField) {
        const fieldName = iconField.fieldPath.replace(`${itemsField.fieldPath}[].`, '');
        mapping.itemIcon = `{{${fieldName}}}`;
      }
      if (emojiField) {
        const fieldName = emojiField.fieldPath.replace(`${itemsField.fieldPath}[].`, '');
        mapping.itemEmoji = `{{${fieldName}}}`;
      }
      if (imageField) {
        const fieldName = imageField.fieldPath.replace(`${itemsField.fieldPath}[].`, '');
        mapping.itemImage = `{{${fieldName}}}`;
      }
    }
  }

  // For stats style, try to map stats
  if (outputStyle === 'stats') {
    const statsField = findField(['_display.stats', 'stats', 'metrics']);
    if (statsField && statsField.fieldType === 'array') {
      const basePath = statsField.fieldPath.replace(/\[\].*$/, '');
      mapping.statsSource = basePath;
      
      const valueField = availableFields.find(f => 
        f.fieldPath.startsWith(`${statsField.fieldPath}[].`) && 
        (f.fieldPath.includes('value') || f.fieldPath.includes('amount') || f.fieldPath.includes('count'))
      );
      const labelField = availableFields.find(f => 
        f.fieldPath.startsWith(`${statsField.fieldPath}[].`) && 
        (f.fieldPath.includes('label') || f.fieldPath.includes('name'))
      );
      const emojiField = availableFields.find(f => 
        f.fieldPath.startsWith(`${statsField.fieldPath}[].`) && 
        f.fieldPath.includes('emoji')
      );
      const trendField = availableFields.find(f => 
        f.fieldPath.startsWith(`${statsField.fieldPath}[].`) && 
        f.fieldPath.includes('trend')
      );

      if (valueField) {
        const fieldName = valueField.fieldPath.replace(`${statsField.fieldPath}[].`, '');
        mapping.statValue = `{{${fieldName}}}`;
      }
      if (labelField) {
        const fieldName = labelField.fieldPath.replace(`${statsField.fieldPath}[].`, '');
        mapping.statLabel = `{{${fieldName}}}`;
      }
      if (emojiField) {
        const fieldName = emojiField.fieldPath.replace(`${statsField.fieldPath}[].`, '');
        mapping.statEmoji = `{{${fieldName}}}`;
      }
      if (trendField) {
        const fieldName = trendField.fieldPath.replace(`${statsField.fieldPath}[].`, '');
        mapping.statTrend = `{{${fieldName}}}`;
      }
    }
  }

  return mapping;
}

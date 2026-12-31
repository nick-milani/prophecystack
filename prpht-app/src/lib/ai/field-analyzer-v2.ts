/**
 * AI-powered Field Analyzer for Output Style Suggestions (v2)
 * 
 * Generates v2 template-based mappings when schema is available.
 */

import type { OutputStyle } from '@/lib/types/output-mapping';
import type { OutputMappingV2 } from '@/lib/types/output-mapping-v2';
import type { ProphecyOutputSchema, OutputFieldDeclaration } from '@/lib/types/output-schema';
import { analyzeFieldsForStyle } from './field-analyzer';
import type { AvailableField } from '@/lib/types/output-mapping';

export interface FieldAnalysisResultV2 {
  suggestedStyle: OutputStyle;
  confidence: number; // 0-1
  reasoning: string;
  suggestedMapping: OutputMappingV2;
  alternativeStyles: Array<{
    style: OutputStyle;
    score: number;
    reasoning: string;
  }>;
}

/**
 * Analyze schema and generate v2 template-based mapping
 */
export function analyzeSchemaForStyle(
  schema: ProphecyOutputSchema,
  availableFields?: AvailableField[] // Optional: for fallback field discovery
): FieldAnalysisResultV2 {
  if (!schema || schema.fields.length === 0) {
    return createDefaultResultV2('text', 'No schema fields available');
  }

  // Use existing field analyzer logic but convert to v2 format
  // For now, convert available fields from schema to AvailableField format
  const fields: AvailableField[] = availableFields || schemaToAvailableFields(schema);

  // Analyze using existing logic
  const analysis = analyzeFieldsForStyle(fields);

  // Convert v1 mapping to v2 template format
  const v2Mapping = convertV1MappingToV2(analysis.suggestedMapping, schema);

  return {
    suggestedStyle: analysis.suggestedStyle,
    confidence: analysis.confidence,
    reasoning: analysis.reasoning,
    suggestedMapping: v2Mapping,
    alternativeStyles: analysis.alternativeStyles,
  };
}

/**
 * Convert schema fields to AvailableField format (for compatibility)
 */
function schemaToAvailableFields(schema: ProphecyOutputSchema): AvailableField[] {
  return schema.fields.map(field => ({
    id: `schema-${field.key}`,
    source: 'step' as const,
    stepId: undefined,
    stepName: undefined,
    fieldPath: field.key,
    fieldType: field.type,
    sampleValue: undefined,
    label: field.key
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .trim()
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' '),
    description: field.description,
  }));
}

/**
 * Convert v1 mapping to v2 template format
 */
function convertV1MappingToV2(
  v1Mapping: any,
  schema: ProphecyOutputSchema
): OutputMappingV2 {
  const v2: OutputMappingV2 = {
    version: 2,
    style: v1Mapping.style,
  };

  // Convert headline
  if (v1Mapping.slots?.headline) {
    v2.headline = fieldMappingToTemplate(v1Mapping.slots.headline);
  }

  // Convert preview
  if (v1Mapping.slots?.preview) {
    v2.preview = fieldMappingToTemplate(v1Mapping.slots.preview);
  }

  // Convert fullContent
  if (v1Mapping.slots?.fullContent) {
    v2.fullContent = fieldMappingToTemplate(v1Mapping.slots.fullContent);
  }

  // Convert items
  if (v1Mapping.slots?.items?.[0]) {
    const item = v1Mapping.slots.items[0];
    
    // Find itemsSource from schema
    const arrayField = schema.fields.find(f => f.type === 'array');
    if (arrayField) {
      v2.itemsSource = arrayField.key;
      
      // Convert item fields
      if (item.label) {
        v2.itemLabel = fieldMappingToTemplate(item.label);
      }
      if (item.sublabel) {
        v2.itemSublabel = fieldMappingToTemplate(item.sublabel);
      }
      if (item.image) {
        v2.itemImage = fieldMappingToTemplate(item.image);
      }
      if (item.emoji) {
        v2.itemEmoji = fieldMappingToTemplate(item.emoji);
      }
      if (item.icon) {
        v2.itemIcon = fieldMappingToTemplate(item.icon);
      }
    }
  }

  // Convert stats
  if (v1Mapping.slots?.stats?.[0]) {
    const stat = v1Mapping.slots.stats[0];
    
    // Find statsSource from schema
    const statsArray = schema.fields.find(f => 
      f.type === 'array' && 
      (f.key.toLowerCase().includes('stat') || f.key.toLowerCase().includes('metric'))
    );
    if (statsArray) {
      v2.statsSource = statsArray.key;
      
      if (stat.value) {
        v2.statValue = fieldMappingToTemplate(stat.value);
      }
      if (stat.label) {
        v2.statLabel = fieldMappingToTemplate(stat.label);
      }
      if (stat.emoji) {
        v2.statEmoji = fieldMappingToTemplate(stat.emoji);
      }
      if (stat.trend) {
        v2.statTrend = fieldMappingToTemplate(stat.trend);
      }
    }
  }

  // Convert images
  if (v1Mapping.slots?.images) {
    const imagesMapping = v1Mapping.slots.images;
    // Try to find images array in schema
    const imagesArray = schema.fields.find(f => 
      f.type === 'array' && 
      (f.key.toLowerCase().includes('image') || f.key.toLowerCase().includes('photo'))
    );
    if (imagesArray) {
      v2.imagesSource = imagesArray.key;
    } else if (imagesMapping.fieldPath) {
      // Use field path directly
      v2.imagesSource = imagesMapping.fieldPath;
    }
  }

  return v2;
}

/**
 * Convert FieldMapping to template string
 */
function fieldMappingToTemplate(mapping: any): string | undefined {
  if (!mapping) return undefined;

  // Try segments first
  if (mapping.segments && Array.isArray(mapping.segments)) {
    return mapping.segments.map((seg: any) => {
      if (seg.type === 'field' && seg.field?.fieldPath) {
        return `{{${seg.field.fieldPath}}}`;
      } else if (seg.type === 'text' && seg.text) {
        return seg.text;
      }
      return '';
    }).join('');
  }

  // Legacy format
  if (mapping.fieldPath) {
    return `{{${mapping.fieldPath}}}`;
  }

  return mapping.fallback;
}

function createDefaultResultV2(style: OutputStyle, reason: string): FieldAnalysisResultV2 {
  return {
    suggestedStyle: style,
    confidence: 0.3,
    reasoning: reason,
    suggestedMapping: {
      version: 2,
      style,
    },
    alternativeStyles: [],
  };
}

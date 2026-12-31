/**
 * Validation for Output Schema and Mapping
 * 
 * Validates schemas and mappings to catch errors early.
 */

import type { ProphecyOutputSchema, OutputFieldDeclaration } from '../types/output-schema';
import type { OutputMappingV2 } from '../types/output-mapping-v2';
import { extractFieldReferences } from './template-resolver';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validate output against declared schema
 */
export function validateOutput(
  output: any,
  schema: ProphecyOutputSchema | null
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!schema) {
    return { valid: true, errors, warnings }; // No schema = no validation
  }

  for (const field of schema.fields) {
    const value = output?.[field.key];

    if (value === undefined) {
      if (!field.optional) {
        errors.push(`Required field '${field.key}' is missing`);
      }
      continue;
    }

    if (!matchesType(value, field.type)) {
      errors.push(`Field '${field.key}' expected ${field.type}, got ${typeof value}`);
    }

    if (field.type === 'array' && field.itemSchema && Array.isArray(value)) {
      validateArrayItems(value, field.itemSchema, field.key, errors, warnings);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Validate mapping against schema
 */
export function validateMapping(
  mapping: OutputMappingV2,
  schema: ProphecyOutputSchema | null
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!schema) {
    warnings.push('No schema available - cannot validate field references');
    return { valid: true, errors, warnings };
  }

  // Extract all field references from templates
  const allTemplates = [
    mapping.headline,
    mapping.preview,
    mapping.fullContent,
    mapping.itemLabel,
    mapping.itemSublabel,
    mapping.itemImage,
    mapping.itemEmoji,
    mapping.itemIcon,
    mapping.statValue,
    mapping.statLabel,
    mapping.statEmoji,
    mapping.statTrend,
  ].filter((t): t is string => typeof t === 'string' && t.length > 0);

  const referencedFields = new Set<string>();
  for (const template of allTemplates) {
    const fields = extractFieldReferences(template);
    fields.forEach(f => referencedFields.add(f));
  }

  // Validate referenced fields exist in schema
  for (const field of referencedFields) {
    if (!schemaHasField(schema, field)) {
      warnings.push(`Template references unknown field '${field}'`);
    }
  }

  // Validate itemsSource exists and is an array
  if (mapping.itemsSource) {
    const sourceField = getSchemaField(schema, mapping.itemsSource);
    if (!sourceField) {
      errors.push(`Items source '${mapping.itemsSource}' not found in schema`);
    } else if (sourceField.type !== 'array') {
      errors.push(`Items source '${mapping.itemsSource}' is not an array`);
    }
  }

  // Validate statsSource exists and is an array
  if (mapping.statsSource) {
    const sourceField = getSchemaField(schema, mapping.statsSource);
    if (!sourceField) {
      errors.push(`Stats source '${mapping.statsSource}' not found in schema`);
    } else if (sourceField.type !== 'array') {
      errors.push(`Stats source '${mapping.statsSource}' is not an array`);
    }
  }

  // Validate imagesSource exists
  if (mapping.imagesSource) {
    const sourceField = getSchemaField(schema, mapping.imagesSource);
    if (!sourceField) {
      errors.push(`Images source '${mapping.imagesSource}' not found in schema`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Check if value matches expected type
 */
function matchesType(value: any, expectedType: string): boolean {
  switch (expectedType) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number';
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    default:
      return false;
  }
}

/**
 * Validate array items against item schema
 */
function validateArrayItems(
  array: any[],
  itemSchema: Record<string, string>,
  arrayKey: string,
  errors: string[],
  warnings: string[]
): void {
  if (array.length === 0) return;

  // Check first few items to validate structure
  const itemsToCheck = array.slice(0, Math.min(5, array.length));

  for (let i = 0; i < itemsToCheck.length; i++) {
    const item = itemsToCheck[i];
    if (typeof item !== 'object' || item === null) {
      warnings.push(`Item ${i} in array '${arrayKey}' is not an object`);
      continue;
    }

    for (const [fieldKey, fieldType] of Object.entries(itemSchema)) {
      const value = item[fieldKey];
      const isOptional = fieldType.endsWith('?');
      const baseType = isOptional ? fieldType.slice(0, -1) : fieldType;

      if (value === undefined || value === null) {
        if (!isOptional) {
          warnings.push(`Item ${i} in array '${arrayKey}' missing required field '${fieldKey}'`);
        }
        continue;
      }

      if (!matchesType(value, baseType)) {
        warnings.push(`Item ${i} in array '${arrayKey}' field '${fieldKey}' expected ${baseType}, got ${typeof value}`);
      }
    }
  }
}

/**
 * Check if schema has a field
 */
function schemaHasField(schema: ProphecyOutputSchema, fieldKey: string): boolean {
  // Handle nested paths (e.g., "user.name")
  const parts = fieldKey.split('.');
  const topLevelKey = parts[0];
  
  const field = schema.fields.find(f => f.key === topLevelKey);
  if (!field) return false;
  
  // If it's a nested path, check if it's an object/array with itemSchema
  if (parts.length > 1) {
    if (field.type === 'array' && field.itemSchema) {
      // Check if nested path exists in itemSchema
      const nestedPath = parts.slice(1).join('.');
      return nestedPath in field.itemSchema;
    }
    // For objects, we'd need to know the object structure
    // For now, assume nested access is valid if top-level exists
    return true;
  }
  
  return true;
}

/**
 * Get a field from schema
 */
function getSchemaField(schema: ProphecyOutputSchema, fieldKey: string): OutputFieldDeclaration | undefined {
  const parts = fieldKey.split('.');
  const topLevelKey = parts[0];
  return schema.fields.find(f => f.key === topLevelKey);
}

// Re-export helper functions
export { schemaHasField, getSchemaField } from '../types/output-schema';

/**
 * Template Resolver
 * 
 * Resolves template strings like "{{fieldName}}" to actual values from data.
 * Supports transforms, fallbacks, and nested field access.
 */

/**
 * Resolve a template string with field references
 * 
 * Syntax:
 * - {{fieldName}} - Insert field value
 * - {{fieldName | transform}} - Apply transform
 * - {{fieldName || "fallback"}} - Fallback if empty
 * - {{field.nested.path}} - Nested field access
 * 
 * Supported transforms:
 * - currency - Format as currency ($1,234.56)
 * - date - Format as date
 * - truncate:50 - Truncate to N characters
 * - percent - Format as percentage
 * - uppercase / lowercase
 */
export function resolveTemplate(
  template: string | undefined | null,
  data: Record<string, any>
): string | null {
  if (!template) return null;

  // Match {{field}} patterns with optional transforms and fallbacks
  // Pattern: {{fieldName | transform || "fallback"}}
  const pattern = /\{\{([^}]+)\}\}/g;

  return template.replace(pattern, (match, content) => {
    // Parse: fieldName | transform || "fallback"
    const parts = content.split('||').map((p: string) => p.trim());
    const mainPart = parts[0];
    const fallback = parts.length > 1 ? parts.slice(1).join(' || ').replace(/^["']|["']$/g, '') : null;

    // Extract field path and transform
    const transformMatch = mainPart.match(/^(.+?)\s*\|\s*(.+)$/);
    const fieldPath = transformMatch ? transformMatch[1].trim() : mainPart.trim();
    const transform = transformMatch ? transformMatch[2].trim() : null;

    // Get value from data using nested path
    let value = getNestedValue(data, fieldPath);

    // Handle undefined/null
    if (value === undefined || value === null) {
      return fallback || '';
    }

    // Apply transform if specified
    if (transform) {
      value = applyTransform(value, transform);
    }

    return String(value);
  });
}

/**
 * Get nested value from object using dot notation
 * Reuses the existing getNestedValue from output-mapping for consistency
 */
import { getNestedValue } from '../types/output-mapping';

/**
 * Apply transform to a value
 */
function applyTransform(value: any, transform: string): string {
  // Handle transform with parameters (e.g., "truncate:50")
  const [transformName, ...params] = transform.split(':');
  const param = params.join(':'); // Rejoin in case param contains ':'

  switch (transformName.trim()) {
    case 'currency':
      if (typeof value === 'number') {
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
        }).format(value);
      }
      return String(value);

    case 'date':
      if (value instanceof Date) {
        return value.toLocaleDateString();
      }
      if (typeof value === 'string' || typeof value === 'number') {
        const date = new Date(value);
        if (!isNaN(date.getTime())) {
          return date.toLocaleDateString();
        }
      }
      return String(value);

    case 'truncate':
      const maxLength = param ? parseInt(param, 10) : 50;
      const str = String(value);
      return str.length > maxLength ? str.substring(0, maxLength) + '...' : str;

    case 'percent':
      if (typeof value === 'number') {
        return `${(value * 100).toFixed(1)}%`;
      }
      return String(value);

    case 'uppercase':
      return String(value).toUpperCase();

    case 'lowercase':
      return String(value).toLowerCase();

    default:
      // Unknown transform, return as-is
      return String(value);
  }
}

/**
 * Extract all field references from a template
 */
export function extractFieldReferences(template: string | undefined | null): string[] {
  if (!template) return [];

  const pattern = /\{\{([^}]+)\}\}/g;
  const fields: string[] = [];
  let match;

  while ((match = pattern.exec(template)) !== null) {
    const content = match[1];
    // Extract field path (before | or ||)
    const fieldPath = content.split('|')[0].trim();
    if (fieldPath && !fields.includes(fieldPath)) {
      fields.push(fieldPath);
    }
  }

  return fields;
}

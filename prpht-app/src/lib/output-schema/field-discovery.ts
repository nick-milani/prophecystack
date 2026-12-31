/**
 * Field Discovery
 * 
 * Recursively discovers all fields from prophecy run output.
 * No schema needed - just extract everything from actual data.
 */

export interface DiscoveredField {
  path: string;           // "title", "items[].name", "stats.count"
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  sample: any;            // Sample value for preview
  isArray: boolean;       // Is this an array or inside an array?
  arrayPath?: string;     // If inside array, which array? "items"
}

/**
 * Recursively extract all fields from an output object
 */
export function extractAllFields(
  output: Record<string, any>,
  pathPrefix = '',
  depth = 0
): DiscoveredField[] {
  if (depth > 5) return []; // Limit recursion depth

  const fields: DiscoveredField[] = [];

  for (const [key, value] of Object.entries(output)) {
    // Skip internal/private keys
    if (key.startsWith('__') || key === 'error' || key === 'stack') continue;

    // Special handling for _display: flatten it into parent path
    // "Create Caption._display.headline" -> "Create Caption.headline"
    if (key === '_display' && value && typeof value === 'object' && !Array.isArray(value)) {
      // Flatten _display fields into the parent path
      const displayFields = extractAllFields(
        value as Record<string, any>,
        pathPrefix, // Use parent path, not pathPrefix._display
        depth + 1
      );
      fields.push(...displayFields);
      continue; // Don't add _display itself as a field
    }

    const fieldPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    const fieldType = getFieldType(value);

    // Create field entry
    fields.push({
      path: fieldPath,
      type: fieldType,
      sample: getSampleValue(value),
      isArray: fieldType === 'array',
      arrayPath: fieldType === 'array' ? fieldPath : undefined,
    });

    // Recurse into objects (but not arrays at this level)
    if (fieldType === 'object' && value && typeof value === 'object' && !Array.isArray(value)) {
      const nestedFields = extractAllFields(
        value as Record<string, any>,
        fieldPath,
        depth + 1
      );
      fields.push(...nestedFields);
    }

    // For arrays, extract item structure from first item
    if (fieldType === 'array' && Array.isArray(value) && value.length > 0) {
      const firstItem = value[0];
      if (firstItem && typeof firstItem === 'object' && !Array.isArray(firstItem)) {
        // Add array item fields with [] notation
        const itemFields = extractAllFields(
          firstItem as Record<string, any>,
          `${fieldPath}[]`,
          depth + 1
        );
        // Mark these as being inside an array
        for (const itemField of itemFields) {
          itemField.arrayPath = fieldPath;
        }
        fields.push(...itemFields);
      }
    }
  }

  return fields;
}

function getFieldType(value: unknown): DiscoveredField['type'] {
  if (value === null || value === undefined) return 'string';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'string';
}

function getSampleValue(value: unknown): any {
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

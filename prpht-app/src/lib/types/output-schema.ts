/**
 * Output Schema Types (v2)
 * 
 * Schema-first approach: Prophecies declare their output structure at creation time.
 * This enables predictable field mapping without requiring runtime discovery.
 */

export interface ProphecyOutputSchema {
  version: 1;
  fields: OutputFieldDeclaration[];
}

export interface OutputFieldDeclaration {
  key: string;                    // Field name: "title", "items", "summary"
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description?: string;           // Human-readable description
  itemSchema?: Record<string, 'string' | 'number' | 'boolean' | 'string?' | 'number?'>;  // For arrays: { label: "string", image: "string?" }
  optional?: boolean;             // Whether field may be missing
}

/**
 * Helper to check if a field exists in schema
 */
export function schemaHasField(schema: ProphecyOutputSchema | null, fieldKey: string): boolean {
  if (!schema) return false;
  return schema.fields.some(f => f.key === fieldKey);
}

/**
 * Get a field declaration from schema
 */
export function getSchemaField(schema: ProphecyOutputSchema | null, fieldKey: string): OutputFieldDeclaration | undefined {
  if (!schema) return undefined;
  return schema.fields.find(f => f.key === fieldKey);
}

/**
 * Get all array fields from schema
 */
export function getArrayFields(schema: ProphecyOutputSchema | null): OutputFieldDeclaration[] {
  if (!schema) return [];
  return schema.fields.filter(f => f.type === 'array');
}

/**
 * Get item schema for an array field
 */
export function getItemSchema(schema: ProphecyOutputSchema | null, arrayFieldKey: string): Record<string, string> | undefined {
  const field = getSchemaField(schema, arrayFieldKey);
  return field?.itemSchema;
}

/**
 * Get top-level (non-array) fields from schema
 */
export function getTopLevelFields(schema: ProphecyOutputSchema | null): OutputFieldDeclaration[] {
  if (!schema) return [];
  return schema.fields.filter(f => f.type !== 'array');
}

/**
 * Field Resolver
 * 
 * Simple helpers to get values from output using field paths.
 * No template syntax - just direct field access.
 */

/**
 * Get a value from output using a field path
 * Supports nested paths like "user.profile.email" or "items[].name"
 */
export function getValue(output: Record<string, any>, path: string): any {
  if (!path || !output) return null;

  // Handle array item paths (for display, we need the array itself)
  if (path.includes('[]')) {
    // Extract array path (e.g., "items[].name" -> "items")
    const arrayPath = path.split('[]')[0];
    return getNestedValue(output, arrayPath);
  }

  return getNestedValue(output, path);
}

/**
 * Get an array from output using a field path
 */
export function getArray(output: Record<string, any>, path: string): any[] | null {
  if (!path || !output) return null;
  
  const value = getNestedValue(output, path);
  return Array.isArray(value) ? value : null;
}

/**
 * Get a value from an array item using relative path
 * Example: item = { name: "Task", due: "Today" }, path = "name" -> "Task"
 */
export function getItemValue(item: Record<string, any>, path: string): any {
  if (!path || !item) return null;
  return getNestedValue(item, path);
}

/**
 * Get nested value using dot notation
 * Also handles _display objects transparently (for flattened paths)
 */
function getNestedValue(obj: Record<string, any>, path: string): any {
  const parts = path.split('.');
  let current: any = obj;

  for (const part of parts) {
    if (current == null || typeof current !== 'object') {
      return null;
    }
    
    // First try direct access
    if (current[part] !== undefined) {
      current = current[part];
    } 
    // If not found, check if there's a _display object containing this field
    else if (current._display && current._display[part] !== undefined) {
      current = current._display[part];
    }
    else {
      return null;
    }
  }

  return current;
}

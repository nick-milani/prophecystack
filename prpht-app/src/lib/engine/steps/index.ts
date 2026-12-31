/**
 * Step Generation Engine
 * 
 * Re-exports step generation functionality from the templates module.
 * This ensures there's a single source of truth for step code generation.
 */

// Re-export types
export type { GeneratedStep } from '../../templates/step-generator';

// Export compatible types for backward compatibility
export interface TemplateStep {
  type: string;
  config: Record<string, unknown>;
}

// Re-export the main function with context support
export { generateStepCode } from '../../templates/step-generator';

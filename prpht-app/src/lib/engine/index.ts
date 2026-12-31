/**
 * ProphecyStack Engine
 * 
 * Unified engine for prophecy creation, execution, and management.
 * This module provides a single source of truth for core prophecy operations,
 * ensuring consistency between mobile and desktop platforms.
 * 
 * Architecture:
 * - Both mobile and desktop APIs should use these functions
 * - Platform-specific concerns are handled via context/options
 * - Core logic remains identical across platforms
 * 
 * Key Components:
 * - Step Registry: Schema-driven step type definitions
 * - Architect: AI-powered workflow generation from natural language
 * - Form Generator: Dynamic form generation from workflow plans
 * - Templates: Pre-built workflow templates (legacy, being phased out)
 * 
 * Usage:
 *   import { 
 *     STEP_REGISTRY, 
 *     generateWorkflowPlan, 
 *     generateFormConfig 
 *   } from '@/lib/engine';
 */

// ============================================
// STEP REGISTRY - Schema-driven step definitions
// ============================================
export {
  STEP_REGISTRY,
  getStepType,
  getStepsByCategory,
  searchStepTypes,
  getAutoConfigurableSteps,
  getRequiredInputs,
  validateInputs,
  getStepRegistrySummary,
  type StepTypeSchema,
  type StepCategory,
  type InputSchema,
  type InputType,
  type InputOption,
  type InputValidation,
  type OutputSchema,
} from './step-registry';

// ============================================
// WORKFLOW ARCHITECT - AI-powered plan generation
// ============================================
export {
  generateWorkflowPlan,
  generateSimplePlan,
  validateWorkflowPlan,
  applyUserInputs,
  isPlanReady,
  generateStepCode as generateStepCodeFromPlan,
  generatePlanCode,
  scheduleToCron,
  type WorkflowPlan,
  type PlannedStep,
  type WorkflowTrigger,
  type RequiredInput,
  type ClarificationRequest,
  type ClarificationOption,
  type QuickConfig,
  type ArchitectOptions,
  type ArchitectResult,
} from './architect';

// ============================================
// FORM GENERATOR - Dynamic form generation
// ============================================
export {
  generateFormConfig,
  serializeFormConfig,
  generateQuickConfigs,
  type FormConfig,
  type FormField,
  type FormFieldType,
  type FormOption,
  type FormValidation,
  type FormCondition,
  type FormSection,
  type SerializedFormConfig,
  type SerializedFormField,
  type KeyboardType,
} from './form-generator';

// ============================================
// LEGACY - Step generation (being replaced by step-registry)
// ============================================
export {
  generateStepCode,
  type GeneratedStep,
  type TemplateStep,
} from './steps';

// ============================================
// SCHEDULE UTILITIES
// ============================================
export {
  convertScheduleToCron,
  cronToHuman,
} from './schedule';

// ============================================
// LEGACY TEMPLATES (being replaced by architect)
// ============================================
export {
  getTemplateById,
  getTemplatesByCategory,
  PREBUILT_TEMPLATES,
  DELIVERY_CHANNEL_OPTIONS,
  type PreBuiltTemplate,
  type TemplatePrompt,
  type DeliveryChannelOption,
} from './templates';


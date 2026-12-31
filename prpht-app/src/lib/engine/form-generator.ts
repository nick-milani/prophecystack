/**
 * Dynamic Form Generator
 * 
 * Generates form configurations from WorkflowPlan.requiredInputs.
 * Used by both mobile (via API) and desktop UI to render dynamic forms.
 * 
 * This ensures consistent form behavior across all platforms.
 */

import type { RequiredInput, WorkflowPlan } from './architect';
import type { InputSchema, InputOption } from './step-registry';

// ============================================
// FORM FIELD TYPES
// ============================================

export interface FormField {
  id: string;
  type: FormFieldType;
  label: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  defaultValue?: unknown;
  
  // Validation
  validation?: FormValidation;
  
  // Options for select fields
  options?: FormOption[];
  
  // Grouping
  group?: string;
  groupLabel?: string;
  
  // Display order
  priority: number;
  
  // Conditional display
  showIf?: FormCondition;
  
  // Metadata
  stepIndex: number;
  stepName: string;
  inputId: string;
  
  // Mobile-specific hints
  keyboardType?: KeyboardType;
  autoCapitalize?: 'none' | 'words' | 'sentences' | 'characters';
  autoComplete?: string;
  
  // Desktop-specific hints
  multiline?: boolean;
  rows?: number;
}

export type FormFieldType = 
  | 'text'
  | 'email'
  | 'phone'
  | 'number'
  | 'url'
  | 'password'
  | 'select'
  | 'multiselect'
  | 'checkbox'
  | 'switch'
  | 'datetime'
  | 'time'
  | 'date'
  | 'cron'
  | 'json'
  | 'textarea';

export type KeyboardType = 
  | 'default'
  | 'email-address'
  | 'numeric'
  | 'phone-pad'
  | 'decimal-pad'
  | 'url';

export interface FormOption {
  value: string;
  label: string;
  emoji?: string;
  description?: string;
  disabled?: boolean;
}

export interface FormValidation {
  required?: boolean;
  pattern?: string;
  patternMessage?: string;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  custom?: (value: unknown) => string | null;
}

export interface FormCondition {
  fieldId: string;
  equals?: unknown;
  notEquals?: unknown;
  contains?: string;
  notContains?: string;
}

export interface FormSection {
  id: string;
  label: string;
  description?: string;
  fields: FormField[];
  collapsed?: boolean;
}

export interface FormConfig {
  /** All fields in display order */
  fields: FormField[];
  
  /** Fields grouped into sections */
  sections: FormSection[];
  
  /** Plan metadata */
  planName: string;
  planDescription: string;
  planIcon: string;
  
  /** Whether form has all required fields filled */
  isValid: (values: Record<string, unknown>) => boolean;
  
  /** Validate a specific field */
  validateField: (fieldId: string, value: unknown) => string | null;
  
  /** Get dependent fields that should show/hide based on current values */
  getDependentFields: (values: Record<string, unknown>) => string[];
}

// ============================================
// FORM GENERATION
// ============================================

/**
 * Generate form configuration from a WorkflowPlan
 */
export function generateFormConfig(plan: WorkflowPlan): FormConfig {
  const fields = plan.requiredInputs.map(input => convertToFormField(input));
  const sections = groupFieldsIntoSections(fields);

  return {
    fields,
    sections,
    planName: plan.name,
    planDescription: plan.description,
    planIcon: plan.icon,
    isValid: (values) => validateForm(fields, values),
    validateField: (fieldId, value) => validateSingleField(fields, fieldId, value),
    getDependentFields: (values) => getVisibleFields(fields, values),
  };
}

/**
 * Convert a RequiredInput to a FormField
 */
function convertToFormField(input: RequiredInput): FormField {
  const field: FormField = {
    id: `${input.stepIndex}_${input.inputId}`,
    type: mapInputType(input.type),
    label: input.label,
    description: input.description,
    placeholder: input.placeholder,
    required: true, // All required inputs are... required
    defaultValue: input.default,
    priority: input.priority,
    stepIndex: input.stepIndex,
    stepName: input.stepName,
    inputId: input.inputId,
    group: input.group,
  };

  // Add validation
  if (input.validation) {
    field.validation = {
      required: true,
      pattern: input.validation.pattern,
      min: input.validation.min,
      max: input.validation.max,
    };
    
    // Map min/max to minLength/maxLength for strings
    if (input.type === 'string') {
      field.validation.minLength = input.validation.min;
      field.validation.maxLength = input.validation.max;
    }
  }

  // Add options
  if (input.options) {
    field.options = input.options.map(opt => ({
      value: opt.value,
      label: opt.label,
      emoji: opt.emoji,
      description: opt.description,
    }));
  }

  // Add type-specific properties
  switch (input.type) {
    case 'email':
      field.keyboardType = 'email-address';
      field.autoCapitalize = 'none';
      field.autoComplete = 'email';
      break;
    case 'phone':
      field.keyboardType = 'phone-pad';
      field.autoComplete = 'tel';
      break;
    case 'number':
      field.keyboardType = 'numeric';
      break;
    case 'url':
      field.keyboardType = 'url';
      field.autoCapitalize = 'none';
      field.autoComplete = 'url';
      break;
    case 'json':
      field.multiline = true;
      field.rows = 4;
      break;
  }

  return field;
}

/**
 * Map InputSchema type to FormFieldType
 */
function mapInputType(type: InputSchema['type']): FormFieldType {
  switch (type) {
    case 'string': return 'text';
    case 'number': return 'number';
    case 'email': return 'email';
    case 'phone': return 'phone';
    case 'url': return 'url';
    case 'select': return 'select';
    case 'multiselect': return 'multiselect';
    case 'boolean': return 'switch';
    case 'json': return 'json';
    case 'cron': return 'cron';
    case 'datetime': return 'datetime';
    case 'duration': return 'number';
    default: return 'text';
  }
}

/**
 * Group fields into sections based on their group property
 */
function groupFieldsIntoSections(fields: FormField[]): FormSection[] {
  const groupedFields = new Map<string, FormField[]>();
  const ungroupedFields: FormField[] = [];

  // Group fields
  for (const field of fields) {
    if (field.group) {
      const existing = groupedFields.get(field.group) || [];
      existing.push(field);
      groupedFields.set(field.group, existing);
    } else {
      ungroupedFields.push(field);
    }
  }

  const sections: FormSection[] = [];

  // Create section for ungrouped fields (if any)
  if (ungroupedFields.length > 0) {
    sections.push({
      id: 'main',
      label: 'Configuration',
      fields: ungroupedFields.sort((a, b) => a.priority - b.priority),
    });
  }

  // Create sections for each group
  for (const [groupId, groupFields] of groupedFields) {
    sections.push({
      id: groupId,
      label: getGroupLabel(groupId),
      description: getGroupDescription(groupId),
      fields: groupFields.sort((a, b) => a.priority - b.priority),
    });
  }

  return sections;
}

/**
 * Get human-readable label for a group
 */
function getGroupLabel(groupId: string): string {
  const labels: Record<string, string> = {
    notification: 'Notification Settings',
    content: 'Content',
    style: 'Style & Tone',
    schedule: 'Schedule',
    data: 'Data Source',
  };
  return labels[groupId] || groupId.charAt(0).toUpperCase() + groupId.slice(1);
}

/**
 * Get description for a group
 */
function getGroupDescription(groupId: string): string | undefined {
  const descriptions: Record<string, string> = {
    notification: 'How should we notify you?',
    content: 'What should the notification say?',
    style: 'Customize the AI\'s writing style',
    schedule: 'When should this run?',
  };
  return descriptions[groupId];
}

// ============================================
// VALIDATION
// ============================================

/**
 * Validate entire form
 */
function validateForm(fields: FormField[], values: Record<string, unknown>): boolean {
  for (const field of fields) {
    const error = validateFieldValue(field, values[field.id]);
    if (error) return false;
  }
  return true;
}

/**
 * Validate a single field by ID
 */
function validateSingleField(
  fields: FormField[], 
  fieldId: string, 
  value: unknown
): string | null {
  const field = fields.find(f => f.id === fieldId);
  if (!field) return null;
  return validateFieldValue(field, value);
}

/**
 * Validate a field value against its validation rules
 */
function validateFieldValue(field: FormField, value: unknown): string | null {
  const { validation, type, required } = field;

  // Check required
  if (required && (value === undefined || value === null || value === '')) {
    return `${field.label} is required`;
  }

  // Skip further validation if empty and not required
  if (!value && !required) return null;

  const stringValue = String(value);

  // Pattern validation
  if (validation?.pattern && !new RegExp(validation.pattern).test(stringValue)) {
    return validation.patternMessage || `${field.label} has an invalid format`;
  }

  // Length validation
  if (validation?.minLength && stringValue.length < validation.minLength) {
    return `${field.label} must be at least ${validation.minLength} characters`;
  }
  if (validation?.maxLength && stringValue.length > validation.maxLength) {
    return `${field.label} must be at most ${validation.maxLength} characters`;
  }

  // Number validation
  if (type === 'number') {
    const numValue = Number(value);
    if (isNaN(numValue)) {
      return `${field.label} must be a number`;
    }
    if (validation?.min !== undefined && numValue < validation.min) {
      return `${field.label} must be at least ${validation.min}`;
    }
    if (validation?.max !== undefined && numValue > validation.max) {
      return `${field.label} must be at most ${validation.max}`;
    }
  }

  // Email validation
  if (type === 'email') {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(stringValue)) {
      return 'Please enter a valid email address';
    }
  }

  // Phone validation
  if (type === 'phone') {
    const phoneRegex = /^\+?[\d\s\-()]{10,}$/;
    if (!phoneRegex.test(stringValue)) {
      return 'Please enter a valid phone number';
    }
  }

  // URL validation
  if (type === 'url') {
    try {
      new URL(stringValue);
    } catch {
      return 'Please enter a valid URL';
    }
  }

  // JSON validation
  if (type === 'json' && stringValue) {
    try {
      JSON.parse(stringValue);
    } catch {
      return 'Please enter valid JSON';
    }
  }

  // Custom validation
  if (validation?.custom) {
    return validation.custom(value);
  }

  return null;
}

/**
 * Get list of field IDs that should be visible based on current values
 */
function getVisibleFields(
  fields: FormField[], 
  values: Record<string, unknown>
): string[] {
  return fields
    .filter(field => {
      if (!field.showIf) return true;
      
      const dependentValue = values[field.showIf.fieldId];
      
      if (field.showIf.equals !== undefined) {
        return dependentValue === field.showIf.equals;
      }
      if (field.showIf.notEquals !== undefined) {
        return dependentValue !== field.showIf.notEquals;
      }
      if (field.showIf.contains) {
        return String(dependentValue).includes(field.showIf.contains);
      }
      if (field.showIf.notContains) {
        return !String(dependentValue).includes(field.showIf.notContains);
      }
      
      return true;
    })
    .map(field => field.id);
}

// ============================================
// SERIALIZATION (for API responses)
// ============================================

/**
 * Serialize form config for API response (mobile-friendly format)
 */
export function serializeFormConfig(config: FormConfig): SerializedFormConfig {
  return {
    planName: config.planName,
    planDescription: config.planDescription,
    planIcon: config.planIcon,
    fields: config.fields.map(serializeField),
    sections: config.sections.map(section => ({
      id: section.id,
      label: section.label,
      description: section.description,
      fieldIds: section.fields.map(f => f.id),
      collapsed: section.collapsed,
    })),
  };
}

function serializeField(field: FormField): SerializedFormField {
  return {
    id: field.id,
    type: field.type,
    label: field.label,
    description: field.description,
    placeholder: field.placeholder,
    required: field.required,
    defaultValue: field.defaultValue,
    options: field.options,
    validation: field.validation ? {
      required: field.validation.required,
      pattern: field.validation.pattern,
      patternMessage: field.validation.patternMessage,
      min: field.validation.min,
      max: field.validation.max,
      minLength: field.validation.minLength,
      maxLength: field.validation.maxLength,
    } : undefined,
    showIf: field.showIf,
    priority: field.priority,
    stepIndex: field.stepIndex,
    stepName: field.stepName,
    inputId: field.inputId,
    keyboardType: field.keyboardType,
    autoCapitalize: field.autoCapitalize,
    autoComplete: field.autoComplete,
    multiline: field.multiline,
    rows: field.rows,
  };
}

export interface SerializedFormConfig {
  planName: string;
  planDescription: string;
  planIcon: string;
  fields: SerializedFormField[];
  sections: Array<{
    id: string;
    label: string;
    description?: string;
    fieldIds: string[];
    collapsed?: boolean;
  }>;
}

export interface SerializedFormField {
  id: string;
  type: FormFieldType;
  label: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  defaultValue?: unknown;
  options?: FormOption[];
  validation?: Omit<FormValidation, 'custom'>;
  showIf?: FormCondition;
  priority: number;
  stepIndex: number;
  stepName: string;
  inputId: string;
  keyboardType?: KeyboardType;
  autoCapitalize?: 'none' | 'words' | 'sentences' | 'characters';
  autoComplete?: string;
  multiline?: boolean;
  rows?: number;
}

// ============================================
// QUICK CONFIG HELPERS
// ============================================

/**
 * Generate quick configuration options for common use cases
 */
export function generateQuickConfigs(plan: WorkflowPlan): Array<{
  id: string;
  label: string;
  description: string;
  values: Record<string, unknown>;
}> {
  const configs: Array<{
    id: string;
    label: string;
    description: string;
    values: Record<string, unknown>;
  }> = [];

  // Find notification-related inputs
  const notificationInputs = plan.requiredInputs.filter(
    input => input.group === 'notification' || input.inputId === 'channels'
  );

  if (notificationInputs.length > 0) {
    configs.push({
      id: 'push-only',
      label: 'Push Notifications Only',
      description: 'Get notified on your phone',
      values: { channels: ['push'] },
    });

    configs.push({
      id: 'email-only',
      label: 'Email Only',
      description: 'Receive updates via email',
      values: { channels: ['email'] },
    });

    configs.push({
      id: 'all-channels',
      label: 'All Channels',
      description: 'Push, email, and SMS',
      values: { channels: ['push', 'email', 'sms'] },
    });
  }

  return configs;
}

export default {
  generateFormConfig,
  serializeFormConfig,
  generateQuickConfigs,
};

/**
 * Template Management Engine
 * 
 * Re-exports template definitions and utilities.
 * The actual template definitions remain in /lib/templates for historical reasons,
 * but should be accessed through this engine module for consistency.
 */

import { DELIVERY_CHANNEL_OPTIONS as _DELIVERY_CHANNEL_OPTIONS } from '../templates';

// Re-export everything from the templates module
export {
  PREBUILT_TEMPLATES,
  DELIVERY_CHANNEL_OPTIONS,
  getTemplateById,
  getTemplatesByCategory,
  type PreBuiltTemplate,
  type TemplatePrompt,
} from '../templates';

// Type for delivery channel options (inferred from the array)
export type DeliveryChannelOption = (typeof _DELIVERY_CHANNEL_OPTIONS)[number];


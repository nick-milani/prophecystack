/**
 * Output Mapping Types
 *
 * Defines the structure for WYSIWYG field mapping in prophecy outputs.
 * Users can map available data fields to visual slots for each output style.
 */

import type { ExtractedContent } from '../run-output-parser';

export type OutputStyle = 'text' | 'carousel' | 'list' | 'cards' | 'grid' | 'stats' | 'summary';

export type FieldSource = 'step' | 'variable' | 'static';

export type FieldType = 'string' | 'number' | 'array' | 'object' | 'boolean';

export type FieldTransform = 'none' | 'format_currency' | 'format_date' | 'truncate';

/**
 * A single segment in a concatenated field mapping
 * Can be either a field reference or static text
 */
export interface SegmentMapping {
  type: 'field' | 'text';
  // For field segments
  field?: {
    source: FieldSource;
    stepId?: string;
    stepName?: string;
    fieldPath: string;
    fallback?: string;
    transform?: FieldTransform;
  };
  // For text segments
  text?: string;
}

/**
 * Mapping a single field to an output slot
 * Supports both single field mapping (backward compatible) and concatenated segments
 */
export interface FieldMapping {
  // New: Concatenated segments (fields + text)
  segments?: SegmentMapping[];
  // Legacy: Single field (for backward compatibility)
  source?: FieldSource;
  stepId?: string;
  stepName?: string;
  fieldPath?: string;        // e.g., "_display.headline", "weather.temperature"
  fallback?: string;        // Static fallback value
  transform?: FieldTransform;
}

/**
 * Mapping for item-based slots (list, carousel, cards)
 */
export interface ItemSlotMapping {
  icon?: FieldMapping;
  emoji?: FieldMapping;
  label: FieldMapping;
  sublabel?: FieldMapping;
  image?: FieldMapping;
}

/**
 * Mapping for stats slots
 */
export interface StatSlotMapping {
  value: FieldMapping;
  label: FieldMapping;
  emoji?: FieldMapping;
  trend?: FieldMapping;     // 'up' | 'down' | 'neutral'
}

/**
 * All available slots for output styles
 */
export interface OutputSlots {
  headline?: FieldMapping;
  preview?: FieldMapping;
  fullContent?: FieldMapping;
  items?: ItemSlotMapping[];
  stats?: StatSlotMapping[];
  images?: FieldMapping;
}

/**
 * Describes a field available for mapping
 */
export interface AvailableField {
  id: string;
  source: FieldSource;
  stepId?: string;
  stepName?: string;
  fieldPath: string;
  fieldType: FieldType;
  sampleValue?: unknown;
  label: string;            // Human-friendly label
  description?: string;     // What this field contains
}

/**
 * Complete output mapping configuration
 */
export interface OutputMapping {
  version: number;          // Schema version for migrations
  style: OutputStyle;
  slots: OutputSlots;
  availableFields?: AvailableField[];
  imagePosition?: 'top' | 'bottom'; // Image position for text style (matching iOS)
}

/**
 * Slot definition for UI rendering
 */
export interface SlotDefinition {
  id: string;
  label: string;
  icon: string;             // SF Symbol name
  isRequired: boolean;
  fieldType: FieldType;
  forStyles: OutputStyle[]; // Which styles use this slot
}

/**
 * Slot definitions for each output style
 */
export const SLOT_DEFINITIONS: SlotDefinition[] = [
  // Universal slots
  { id: 'headline', label: 'Headline', icon: 'character.textbox', isRequired: false, fieldType: 'string', forStyles: ['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary'] },

  // Text/Summary slots
  { id: 'preview', label: 'Preview', icon: 'doc.text', isRequired: false, fieldType: 'string', forStyles: ['text', 'summary'] },
  { id: 'fullContent', label: 'Full Content', icon: 'doc.plaintext', isRequired: false, fieldType: 'string', forStyles: ['text', 'summary'] },
  { id: 'images', label: 'Images', icon: 'photo', isRequired: false, fieldType: 'array', forStyles: ['text', 'carousel', 'list', 'cards', 'grid', 'summary'] },

  // Item-based slots (used by list, carousel, cards, grid)
  { id: 'items.label', label: 'Item Title', icon: 'textformat', isRequired: true, fieldType: 'string', forStyles: ['carousel', 'list', 'cards', 'grid', 'summary'] },
  { id: 'items.sublabel', label: 'Item Subtitle', icon: 'text.below.photo', isRequired: false, fieldType: 'string', forStyles: ['carousel', 'list', 'cards', 'grid'] },
  { id: 'items.icon', label: 'Item Icon', icon: 'square.grid.2x2', isRequired: false, fieldType: 'string', forStyles: ['list', 'cards', 'grid'] },
  { id: 'items.emoji', label: 'Item Emoji', icon: 'face.smiling', isRequired: false, fieldType: 'string', forStyles: ['list', 'cards', 'grid'] },
  { id: 'items.image', label: 'Item Image', icon: 'photo', isRequired: false, fieldType: 'string', forStyles: ['carousel', 'cards'] },

  // Stats slots
  { id: 'stats.value', label: 'Stat Value', icon: 'number', isRequired: true, fieldType: 'string', forStyles: ['stats'] },
  { id: 'stats.label', label: 'Stat Label', icon: 'tag', isRequired: true, fieldType: 'string', forStyles: ['stats'] },
  { id: 'stats.emoji', label: 'Stat Emoji', icon: 'face.smiling', isRequired: false, fieldType: 'string', forStyles: ['stats'] },
  { id: 'stats.trend', label: 'Stat Trend', icon: 'arrow.up.arrow.down', isRequired: false, fieldType: 'string', forStyles: ['stats'] },
];

/**
 * Get slot definitions for a specific output style
 */
export function getSlotsForStyle(style: OutputStyle): SlotDefinition[] {
  return SLOT_DEFINITIONS.filter(slot => slot.forStyles.includes(style));
}

/**
 * Create a default mapping for a style with auto-detected fields
 */
export function createDefaultMapping(
  style: OutputStyle,
  availableFields: AvailableField[]
): OutputMapping {
  const mapping: OutputMapping = {
    version: 1,
    style,
    slots: {},
    availableFields,
  };

  // Try to auto-map common fields
  const findField = (patterns: string[]): AvailableField | undefined => {
    for (const pattern of patterns) {
      const field = availableFields.find(f =>
        f.fieldPath.toLowerCase().includes(pattern.toLowerCase()) ||
        f.label.toLowerCase().includes(pattern.toLowerCase())
      );
      if (field) return field;
    }
    return undefined;
  };

  // Map headline
  const headlineField = findField(['headline', 'title', 'subject', 'name']);
  if (headlineField) {
    mapping.slots.headline = {
      source: headlineField.source,
      stepId: headlineField.stepId,
      stepName: headlineField.stepName,
      fieldPath: headlineField.fieldPath,
    };
  }

  // Map preview
  const previewField = findField(['preview', 'summary', 'description', 'excerpt']);
  if (previewField) {
    mapping.slots.preview = {
      source: previewField.source,
      stepId: previewField.stepId,
      stepName: previewField.stepName,
      fieldPath: previewField.fieldPath,
    };
  }

  // Map items for list/carousel/cards
  if (['carousel', 'list', 'cards', 'grid', 'summary'].includes(style)) {
    const itemsField = findField(['items', 'results', 'data', 'entries', 'list']);
    if (itemsField && itemsField.fieldType === 'array') {
      mapping.slots.items = [{
        label: {
          source: itemsField.source,
          stepId: itemsField.stepId,
          stepName: itemsField.stepName,
          fieldPath: `${itemsField.fieldPath}[].label`,
        },
      }];
    }
  }

  // Map stats
  if (style === 'stats') {
    const statsField = findField(['stats', 'metrics', 'values', 'numbers']);
    if (statsField && statsField.fieldType === 'array') {
      mapping.slots.stats = [{
        value: {
          source: statsField.source,
          stepId: statsField.stepId,
          stepName: statsField.stepName,
          fieldPath: `${statsField.fieldPath}[].value`,
        },
        label: {
          source: statsField.source,
          stepId: statsField.stepId,
          stepName: statsField.stepName,
          fieldPath: `${statsField.fieldPath}[].label`,
        },
      }];
    }
  }

  return mapping;
}

/**
 * Render a FieldMapping to a string value by resolving fields and concatenating segments
 * This is used when displaying mapped output values
 */
export function renderFieldMapping(
  mapping: FieldMapping | null | undefined,
  data: Record<string, any>
): string {
  if (!mapping) return '';

  // New format: concatenated segments
  if (mapping.segments && mapping.segments.length > 0) {
    return mapping.segments
      .map((segment) => {
        if (segment.type === 'text') {
          return segment.text || '';
        } else if (segment.type === 'field' && segment.field) {
          // Resolve field value from data
          const fieldPath = segment.field.fieldPath;
          const value = getNestedValue(data, fieldPath);
          if (value !== null && value !== undefined) {
            return String(value);
          }
          // Use fallback if available
          return segment.field.fallback || '';
        }
        return '';
      })
      .join('');
  }

  // Legacy format: single field
  if (mapping.fieldPath && mapping.source) {
    const value = getNestedValue(data, mapping.fieldPath);
    if (value !== null && value !== undefined) {
      return String(value);
    }
    return mapping.fallback || '';
  }

  return '';
}

/**
 * Helper to get nested value from object using dot notation path
 * e.g., "user.name" -> data.user.name
 */
export function getNestedValue(data: any, path: string): any {
  if (!data || !path) return null;

  const parts = path.split('.');
  let current = data;

  for (const part of parts) {
    if (current === null || current === undefined) return null;
    // Handle array access like "items[0].name"
    if (part.includes('[')) {
      const [key, indexStr] = part.split('[');
      const index = parseInt(indexStr.replace(']', ''), 10);
      if (key) {
        current = current[key];
      }
      if (current && Array.isArray(current) && !isNaN(index)) {
        current = current[index];
      }
    } else {
      current = current[part];
    }
  }

  return current;
}

/**
 * Extract a value from a FieldMapping, handling both legacy and segments format
 * Also handles step-specific mappings
 */
function extractFieldValue(
  mapping: FieldMapping,
  outputs: Record<string, any>,
  steps?: any[]
): string | null {
  if (!mapping) return null;

  // Try segments format first (new concatenated format)
  if (mapping.segments && mapping.segments.length > 0) {
    return mapping.segments
      .map((segment) => {
        if (segment.type === 'text') {
          return segment.text || '';
        } else if (segment.type === 'field' && segment.field) {
          const fieldPath = segment.field.fieldPath;
          let value: any = null;

          // Try to get from outputs first
          if (outputs) {
            value = getNestedValue(outputs, fieldPath);
          }

          // If not found and mapping has stepId, try step output
          if ((value === null || value === undefined) && segment.field.stepId && steps) {
            const targetStep = steps.find((s: any) => 
              s.stepId === segment.field!.stepId || s.stepName === segment.field!.stepName
            );
            if (targetStep?.outputData && typeof targetStep.outputData === 'object') {
              value = getNestedValue(targetStep.outputData, fieldPath);
            }
          }

          if (value !== null && value !== undefined) {
            return String(value);
          }
          return segment.field.fallback || '';
        }
        return '';
      })
      .join('');
  }

  // Legacy format: single field
  if (mapping.fieldPath) {
    let value: any = null;

    // Try to get from outputs first
    if (outputs) {
      value = getNestedValue(outputs, mapping.fieldPath);
    }

    // If not found and mapping has stepId, try step output
    if ((value === null || value === undefined) && mapping.stepId && steps) {
      const targetStep = steps.find((s: any) => 
        s.stepId === mapping.stepId || s.stepName === mapping.stepName
      );
      if (targetStep?.outputData && typeof targetStep.outputData === 'object') {
        value = getNestedValue(targetStep.outputData, mapping.fieldPath);
      }
    }

    if (value !== null && value !== undefined) {
      return String(value);
    }
    return mapping.fallback || null;
  }

  return null;
}

/**
 * Extract images from a FieldMapping (handles arrays of URLs/objects)
 */
function extractImages(
  mapping: FieldMapping,
  outputs: Record<string, any>,
  steps?: any[]
): string[] | null {
  if (!mapping) return null;

  let mappedValue: any = null;

  // Try segments format first
  if (mapping.segments && mapping.segments.length > 0) {
    const imageSegment = mapping.segments.find(s => s.type === 'field' && s.field);
    if (imageSegment?.field?.fieldPath) {
      const fieldPath = imageSegment.field.fieldPath;
      
      // Try outputs first
      if (outputs) {
        mappedValue = getNestedValue(outputs, fieldPath);
      }

      // Try step output if stepId specified
      if ((mappedValue === null || mappedValue === undefined) && imageSegment.field.stepId && steps) {
        const targetStep = steps.find((s: any) => 
          s.stepId === imageSegment.field!.stepId || s.stepName === imageSegment.field!.stepName
        );
        if (targetStep?.outputData && typeof targetStep.outputData === 'object') {
          mappedValue = getNestedValue(targetStep.outputData, fieldPath);
        }
      }
    }
  } else if (mapping.fieldPath) {
    // Legacy format
    if (outputs) {
      mappedValue = getNestedValue(outputs, mapping.fieldPath);
    }

    if ((mappedValue === null || mappedValue === undefined) && mapping.stepId && steps) {
      const targetStep = steps.find((s: any) => 
        s.stepId === mapping.stepId || s.stepName === mapping.stepName
      );
      if (targetStep?.outputData && typeof targetStep.outputData === 'object') {
        mappedValue = getNestedValue(targetStep.outputData, mapping.fieldPath);
      }
    }
  }

  if (!mappedValue) return null;

  // Handle arrays
  if (Array.isArray(mappedValue)) {
    const images = mappedValue
      .map((item: any) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          return item.url || item.image || item.imageUrl || item.src || null;
        }
        return null;
      })
      .filter((img: string | null): img is string => typeof img === 'string' && img.trim().length > 0);
    return images.length > 0 ? images : null;
  }

  // Handle single string
  if (typeof mappedValue === 'string' && mappedValue.trim()) {
    return [mappedValue.trim()];
  }

  // Handle single object
  if (mappedValue && typeof mappedValue === 'object') {
    const url = mappedValue.url || mappedValue.image || mappedValue.imageUrl || mappedValue.src;
    if (typeof url === 'string' && url.trim()) {
      return [url.trim()];
    }
  }

  return null;
}

/**
 * Apply output mapping to extracted content
 * This applies all mapped slots (headline, preview, items, images, etc.) to the extracted content
 */
export function applyOutputMapping(
  extracted: ExtractedContent,
  outputMapping: OutputMapping | null,
  outputs: Record<string, any> | null,
  steps?: any[]
): ExtractedContent {
  if (!outputMapping || !outputs || typeof outputs !== 'object') {
    return extracted;
  }

  const slots = outputMapping.slots;
  const updated: Partial<ExtractedContent> = {};

  // Apply headline mapping
  if (slots.headline) {
    const mappedHeadline = extractFieldValue(slots.headline, outputs, steps);
    if (mappedHeadline) {
      updated.headline = mappedHeadline;
    }
  }

  // Apply preview mapping
  if (slots.preview) {
    const mappedPreview = extractFieldValue(slots.preview, outputs, steps);
    if (mappedPreview !== null) {
      updated.preview = mappedPreview;
    }
  }

  // Apply fullContent mapping
  if (slots.fullContent) {
    const mappedFullContent = extractFieldValue(slots.fullContent, outputs, steps);
    if (mappedFullContent !== null) {
      updated.fullContent = mappedFullContent;
    }
  }

  // Apply images mapping
  if (slots.images) {
    const mappedImages = extractImages(slots.images, outputs, steps);
    if (mappedImages) {
      updated.images = mappedImages;
    }
  }

  // Apply items mapping (for carousel, list, cards, etc.)
  if (slots.items && slots.items.length > 0) {
    const itemMapping = slots.items[0]; // Use first item mapping template
    
    // Try to find the source array from the label mapping
    let sourceArray: any[] | null = null;
    
    if (itemMapping.label.fieldPath) {
      // Extract array path (e.g., "items" from "items[0].label" or just "items")
      const fieldPath = itemMapping.label.fieldPath;
      if (fieldPath.includes('[')) {
        const arrayPath = fieldPath.split('[')[0];
        const arrayValue = getNestedValue(outputs, arrayPath);
        if (Array.isArray(arrayValue)) {
          sourceArray = arrayValue;
        }
      } else {
        // Try the field path directly - might be an array
        const arrayValue = getNestedValue(outputs, fieldPath);
        if (Array.isArray(arrayValue)) {
          sourceArray = arrayValue;
        }
      }
    }

    // If not found, try common array field names
    if (!sourceArray) {
      const commonPaths = ['items', 'results', 'data', 'entries', 'list', 'cards'];
      for (const path of commonPaths) {
        const value = getNestedValue(outputs, path);
        if (Array.isArray(value) && value.length > 0) {
          sourceArray = value;
          break;
        }
      }
    }

    // If still not found, try to find any array in outputs that might be items
    if (!sourceArray) {
      for (const key in outputs) {
        const value = outputs[key];
        if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'object') {
          sourceArray = value;
          break;
        }
      }
    }

    if (sourceArray && sourceArray.length > 0) {
      const mappedItems = sourceArray.map((item: any, index: number) => {
        const itemObj: any = { icon: 'circle.fill', label: '', sublabel: undefined, image: undefined };

        // Helper to extract field from item, handling both direct field paths and array notation
        const extractItemField = (mapping: FieldMapping | undefined): string | null => {
          if (!mapping) return null;
          
          // If fieldPath has array notation like "items[0].label", extract just the field part
          let fieldPath = mapping.fieldPath || '';
          if (mapping.segments && mapping.segments.length > 0) {
            const fieldSegment = mapping.segments.find(s => s.type === 'field' && s.field);
            if (fieldSegment?.field?.fieldPath) {
              fieldPath = fieldSegment.field.fieldPath;
            }
          }
          
          // Remove array index notation and get the field name
          // e.g., "items[0].label" -> "label", or "items.label" -> "label"
          let fieldName = fieldPath;
          if (fieldPath.includes('.')) {
            const parts = fieldPath.split('.');
            // If last part has [0], remove it
            const lastPart = parts[parts.length - 1];
            fieldName = lastPart.replace(/\[\d+\]/, '');
          } else if (fieldPath.includes('[')) {
            fieldName = fieldPath.split('[')[0];
          }
          
          // Try to get value from item object using the field name
          if (fieldName && item && typeof item === 'object') {
            const value = getNestedValue(item, fieldName);
            if (value !== null && value !== undefined) {
              return String(value);
            }
            // Try full path
            const fullValue = getNestedValue(item, fieldPath.replace(/\[\d+\]/, ''));
            if (fullValue !== null && fullValue !== undefined) {
              return String(fullValue);
            }
          }
          
          // Fallback to extractFieldValue which handles segments
          return extractFieldValue(mapping, item, steps);
        };

        // Map label
        if (itemMapping.label) {
          const labelValue = extractItemField(itemMapping.label);
          if (labelValue) itemObj.label = labelValue;
        }

        // Map sublabel
        if (itemMapping.sublabel) {
          const sublabelValue = extractItemField(itemMapping.sublabel);
          if (sublabelValue) itemObj.sublabel = sublabelValue;
        }

        // Map icon
        if (itemMapping.icon) {
          const iconValue = extractItemField(itemMapping.icon);
          if (iconValue) itemObj.icon = iconValue;
        }

        // Map emoji
        if (itemMapping.emoji) {
          const emojiValue = extractItemField(itemMapping.emoji);
          if (emojiValue) itemObj.emoji = emojiValue;
        }

        // Map image - try to extract from item object
        if (itemMapping.image) {
          let imageValue: string[] | null = null;
          
          // Try to get image from item object directly
          if (item && typeof item === 'object') {
            const imageUrl = item.image || item.imageUrl || item.url || item.src;
            if (typeof imageUrl === 'string' && imageUrl.trim()) {
              imageValue = [imageUrl.trim()];
            } else if (Array.isArray(imageUrl)) {
              imageValue = imageUrl.filter((url: any) => typeof url === 'string').map((url: string) => url.trim());
            }
          }
          
          // Fallback to extractImages
          if (!imageValue) {
            imageValue = extractImages(itemMapping.image, item, steps);
          }
          
          if (imageValue && imageValue.length > 0) {
            itemObj.image = imageValue[0]; // Items typically have single image
          }
        }

        return itemObj;
      }).filter((item: any) => item.label); // Only include items with labels

      if (mappedItems.length > 0) {
        updated.items = mappedItems as any;
      }
    }
  }

  // Apply stats mapping
  if (slots.stats && slots.stats.length > 0) {
    const statMapping = slots.stats[0]; // Use first stat mapping template
    
    // Try to find stats array
    let sourceArray: any[] | null = null;
    if (statMapping.value.fieldPath) {
      const arrayPath = statMapping.value.fieldPath.split('[')[0];
      const arrayValue = getNestedValue(outputs, arrayPath);
      if (Array.isArray(arrayValue)) {
        sourceArray = arrayValue;
      }
    }

    if (sourceArray && sourceArray.length > 0) {
      const mappedStats = sourceArray.map((stat: any) => {
        const statObj: any = { value: '', label: '' };

        if (statMapping.value) {
          const valueStr = extractFieldValue(statMapping.value, stat, []);
          if (valueStr) statObj.value = valueStr;
        }

        if (statMapping.label) {
          const labelStr = extractFieldValue(statMapping.label, stat, []);
          if (labelStr) statObj.label = labelStr;
        }

        if (statMapping.emoji) {
          const emojiStr = extractFieldValue(statMapping.emoji, stat, []);
          if (emojiStr) statObj.emoji = emojiStr;
        }

        if (statMapping.trend) {
          const trendStr = extractFieldValue(statMapping.trend, stat, []);
          if (trendStr && ['up', 'down', 'neutral'].includes(trendStr)) {
            statObj.trend = trendStr as 'up' | 'down' | 'neutral';
          }
        }

        return statObj;
      }).filter((stat: any) => stat.value && stat.label);

      if (mappedStats.length > 0) {
        updated.stats = mappedStats as any;
      }
    }
  }

  // Merge updates with original extracted content
  return { ...extracted, ...updated };
}

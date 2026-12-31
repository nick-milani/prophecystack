/**
 * Auto-Assignment
 * 
 * Automatically assigns fields to display slots based on smart defaults.
 * Uses field name patterns to make intelligent guesses.
 */

import type { DiscoveredField } from './field-discovery';

export interface DisplayMapping {
  style: 'text' | 'list' | 'carousel' | 'cards' | 'grid' | 'stats' | 'summary';

  // Simple field references (just the path, no template syntax)
  headline?: string;      // "title"
  preview?: string;       // "summary"
  fullContent?: string;   // "content"

  // For lists/arrays
  itemsSource?: string;   // "items"
  itemLabel?: string;     // "name" (relative to item)
  itemSublabel?: string;  // "description"
  itemImage?: string;     // "imageUrl"
  itemEmoji?: string;     // "emoji"
  itemIcon?: string;      // "icon"
  itemUrl?: string;       // "url" (relative to item)

  // For stats
  statsSource?: string;   // "metrics"
  statValue?: string;     // "value"
  statLabel?: string;     // "label"
  statEmoji?: string;     // "emoji"
  statTrend?: string;     // "trend"

  // Images
  imagesSource?: string;  // "images"
  imagePosition?: 'top' | 'bottom';  // Where to show images in text layout (default: top)
}

/**
 * Auto-assign fields to display slots based on field names
 */
export function autoAssignMapping(fields: DiscoveredField[]): DisplayMapping {
  const mapping: DisplayMapping = {
    style: 'text', // Default
  };

  // Find headline (first match wins)
  const headlineField = findFieldByPatterns(fields, ['title', 'headline', 'name', 'subject', 'header'], 'string');
  if (headlineField) {
    mapping.headline = headlineField.path;
  }

  // Find preview
  const previewField = findFieldByPatterns(fields, ['preview', 'summary', 'description', 'content', 'body', 'text', 'message'], 'string');
  if (previewField) {
    mapping.preview = previewField.path;
  }

  // Find fullContent
  const fullContentField = findFieldByPatterns(fields, ['fullContent', 'full_content', 'full', 'content', 'body', 'text'], 'string');
  if (fullContentField && fullContentField.path !== previewField?.path) {
    mapping.fullContent = fullContentField.path;
  }

  // Find items source (first array of objects)
  const itemsSourceField = findFieldByPatterns(fields, ['items', 'results', 'data', 'entries', 'list', 'records', 'tasks', 'forecast', 'cards'], 'array');
  if (itemsSourceField) {
    mapping.itemsSource = itemsSourceField.path;
    mapping.style = 'list'; // Default to list if we have items

    // Find item fields (relative to the array)
    const itemFields = fields.filter(f => f.arrayPath === itemsSourceField.path);
    
    const itemLabelField = findFieldByPatterns(itemFields, ['label', 'name', 'title', 'text', 'value'], 'string');
    if (itemLabelField) {
      // Extract field name from path like "items[].name" -> "name"
      mapping.itemLabel = itemLabelField.path.replace(`${itemsSourceField.path}[].`, '');
    }

    const itemSublabelField = findFieldByPatterns(itemFields, ['sublabel', 'subtitle', 'description', 'detail', 'secondary'], 'string');
    if (itemSublabelField) {
      mapping.itemSublabel = itemSublabelField.path.replace(`${itemsSourceField.path}[].`, '');
    }

    const itemImageField = findFieldByPatterns(itemFields, ['image', 'imageUrl', 'img', 'photo', 'thumbnail', 'picture', 'url'], 'string');
    if (itemImageField) {
      mapping.itemImage = itemImageField.path.replace(`${itemsSourceField.path}[].`, '');
    }

    const itemEmojiField = findFieldByPatterns(itemFields, ['emoji', 'icon', 'symbol'], 'string');
    if (itemEmojiField) {
      mapping.itemEmoji = itemEmojiField.path.replace(`${itemsSourceField.path}[].`, '');
    }

    const itemIconField = findFieldByPatterns(itemFields, ['icon', 'sfSymbol', 'symbol'], 'string');
    if (itemIconField && itemIconField.path !== itemEmojiField?.path) {
      mapping.itemIcon = itemIconField.path.replace(`${itemsSourceField.path}[].`, '');
    }
    
    // Find URL field (but don't use it for image - URL is for clickable links)
    const itemUrlField = findFieldByPatterns(itemFields, ['url', 'link', 'href', 'webUrl'], 'string');
    if (itemUrlField && itemUrlField.path !== itemImageField?.path) {
      mapping.itemUrl = itemUrlField.path.replace(`${itemsSourceField.path}[].`, '');
    }
  }

  // Find stats source
  const statsSourceField = findFieldByPatterns(fields, ['stats', 'metrics', 'numbers', 'kpis', 'values'], 'array');
  if (statsSourceField) {
    mapping.statsSource = statsSourceField.path;
    mapping.style = 'stats';

    const statFields = fields.filter(f => f.arrayPath === statsSourceField.path);
    
    const statValueField = findFieldByPatterns(statFields, ['value', 'amount', 'count', 'number'], ['string', 'number']);
    if (statValueField) {
      mapping.statValue = statValueField.path.replace(`${statsSourceField.path}[].`, '');
    }

    const statLabelField = findFieldByPatterns(statFields, ['label', 'name', 'title'], 'string');
    if (statLabelField) {
      mapping.statLabel = statLabelField.path.replace(`${statsSourceField.path}[].`, '');
    }

    const statEmojiField = findFieldByPatterns(statFields, ['emoji', 'icon'], 'string');
    if (statEmojiField) {
      mapping.statEmoji = statEmojiField.path.replace(`${statsSourceField.path}[].`, '');
    }

    const statTrendField = findFieldByPatterns(statFields, ['trend', 'direction', 'change'], 'string');
    if (statTrendField) {
      mapping.statTrend = statTrendField.path.replace(`${statsSourceField.path}[].`, '');
    }
  }

  // Find images source
  const imagesSourceField = findFieldByPatterns(fields, ['images', 'photos', 'pictures'], 'array');
  if (imagesSourceField) {
    mapping.imagesSource = imagesSourceField.path;
  }

  return mapping;
}

/**
 * Clean up legacy template syntax from saved mappings
 * Converts "{{field}}" or "{{_display.headline}}" to just "field"
 */
export function cleanDisplayMapping(mapping: any): DisplayMapping {
  if (!mapping || typeof mapping !== 'object') {
    return { style: 'text' };
  }

  const cleaned: DisplayMapping = {
    style: mapping.style || 'text',
  };

  // Helper to clean a field path
  const cleanPath = (value: any): string | undefined => {
    if (!value || typeof value !== 'string') return undefined;
    
    // Remove template syntax: {{field}} -> field
    let cleaned = value.replace(/\{\{/g, '').replace(/\}\}/g, '');
    
    // Remove _display. anywhere in the path (not just at start)
    // Handles cases like "Roll & Visualize._display.headline" -> "Roll & Visualize.headline"
    cleaned = cleaned.replace(/\._display\./g, '.').replace(/^_display\./, '');
    
    // Remove any remaining template artifacts
    cleaned = cleaned.trim();
    
    return cleaned || undefined;
  };

  cleaned.headline = cleanPath(mapping.headline);
  cleaned.preview = cleanPath(mapping.preview);
  cleaned.fullContent = cleanPath(mapping.fullContent);
  cleaned.itemsSource = cleanPath(mapping.itemsSource);
  cleaned.itemLabel = cleanPath(mapping.itemLabel);
  cleaned.itemSublabel = cleanPath(mapping.itemSublabel);
  cleaned.itemImage = cleanPath(mapping.itemImage);
  cleaned.itemEmoji = cleanPath(mapping.itemEmoji);
  cleaned.itemIcon = cleanPath(mapping.itemIcon);
  cleaned.itemUrl = cleanPath(mapping.itemUrl);
  cleaned.statsSource = cleanPath(mapping.statsSource);
  cleaned.statValue = cleanPath(mapping.statValue);
  cleaned.statLabel = cleanPath(mapping.statLabel);
  cleaned.statEmoji = cleanPath(mapping.statEmoji);
  cleaned.statTrend = cleanPath(mapping.statTrend);
  cleaned.imagesSource = cleanPath(mapping.imagesSource);

  return cleaned;
}

/**
 * Find a field matching any of the given patterns
 */
function findFieldByPatterns(
  fields: DiscoveredField[],
  patterns: string[],
  type: DiscoveredField['type'] | DiscoveredField['type'][]
): DiscoveredField | undefined {
  const types = Array.isArray(type) ? type : [type];
  
  for (const pattern of patterns) {
    const field = fields.find(f => {
      const matchesType = types.includes(f.type);
      const matchesPattern = f.path.toLowerCase().includes(pattern.toLowerCase()) ||
                            f.path.toLowerCase() === pattern.toLowerCase();
      return matchesType && matchesPattern;
    });
    if (field) return field;
  }
  
  return undefined;
}

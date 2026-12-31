/**
 * Apply Display Mapping
 * 
 * Applies a simple display mapping to output data.
 * Much simpler than the old template-based system.
 */

import type { DisplayMapping } from './auto-assign';
import { getValue, getArray, getItemValue } from './field-resolver';

export interface RenderedOutput {
  headline: string | null;
  preview: string | null;
  fullContent: string | null;
  items: Array<{
    label: string;
    sublabel?: string;
    image?: string;
    emoji?: string;
    icon?: string;
    url?: string;
  }> | null;
  stats: Array<{
    value: string;
    label: string;
    emoji?: string;
    trend?: 'up' | 'down' | 'neutral';
  }> | null;
  images: string[] | null;
}

/**
 * Apply display mapping to output data
 */
export function applyDisplayMapping(
  mapping: DisplayMapping,
  output: Record<string, any>
): RenderedOutput {
  const result: RenderedOutput = {
    headline: null,
    preview: null,
    fullContent: null,
    items: null,
    stats: null,
    images: null,
  };

  // Helper to safely convert value to string (reject objects/arrays)
  const safeString = (value: any): string | null => {
    if (value == null) return null;
    // Reject arrays and objects
    if (Array.isArray(value) || (typeof value === 'object' && value.constructor === Object)) {
      return null;
    }
    const str = String(value);
    // Reject obvious serialization artifacts
    if (str === '[object Object]' || str === '[object Array]') {
      return null;
    }
    return str.trim() || null;
  };

  // Headline
  if (mapping.headline) {
    const value = getValue(output, mapping.headline);
    result.headline = safeString(value);
  }

  // Preview
  if (mapping.preview) {
    const value = getValue(output, mapping.preview);
    result.preview = safeString(value);
  }

  // Full Content
  if (mapping.fullContent) {
    const value = getValue(output, mapping.fullContent);
    result.fullContent = safeString(value);
  }

  // Items
  if (mapping.itemsSource) {
    const itemsArray = getArray(output, mapping.itemsSource);
    if (itemsArray && Array.isArray(itemsArray)) {
      // Pre-fetch images array if imagesSource is set (for fallback matching by index)
      let imagesArray: string[] | null = null;
      if (mapping.imagesSource) {
        const imgs = getArray(output, mapping.imagesSource);
        if (imgs && Array.isArray(imgs)) {
          imagesArray = imgs.map(img => {
            if (typeof img === 'string') return img;
            if (img && typeof img === 'object') {
              return img.url || img.image || img.imageUrl || img.src || null;
            }
            return null;
          }).filter((img): img is string => !!img);
        }
      }

      result.items = itemsArray.map((item, index) => {
        if (typeof item !== 'object' || item === null) {
          const str = String(item);
          // Filter out [object Object] strings
          if (str === '[object Object]' || str === '[object Array]') {
            return null;
          }
          return { label: str };
        }

        // Helper to safely convert value to string (reject objects/arrays)
        const safeString = (value: any): string | undefined => {
          if (value == null) return undefined;
          // Reject arrays and objects
          if (Array.isArray(value) || (typeof value === 'object' && value.constructor === Object)) {
            return undefined;
          }
          const str = String(value);
          // Reject obvious serialization artifacts
          if (str === '[object Object]' || str === '[object Array]') {
            return undefined;
          }
          return str.trim() || undefined;
        };

        const label = mapping.itemLabel
          ? getItemValue(item, mapping.itemLabel)
          : null;
        const sublabel = mapping.itemSublabel
          ? getItemValue(item, mapping.itemSublabel)
          : undefined;
        
        // Try itemImage first (field inside each item)
        let image = mapping.itemImage
          ? getItemValue(item, mapping.itemImage)
          : undefined;
        
        // Fallback: if no itemImage but we have imagesSource array, match by index
        if (!image && imagesArray && imagesArray[index]) {
          image = imagesArray[index];
        }
        
        // Another fallback: check common image field names directly on the item
        // Only use string values, not objects
        if (!image) {
          const candidates = [item.imageUrl, item.image, item.img, item.thumbnail, item.picture];
          for (const candidate of candidates) {
            if (typeof candidate === 'string' && candidate.trim()) {
              image = candidate;
              break;
            }
          }
          // Only use item.url if it's a string (not an object)
          if (!image && typeof item.url === 'string' && item.url.trim()) {
            image = item.url;
          }
        }

        const emoji = mapping.itemEmoji
          ? getItemValue(item, mapping.itemEmoji)
          : undefined;
        const icon = mapping.itemIcon
          ? getItemValue(item, mapping.itemIcon)
          : undefined;
        
        // Extract URL - try itemUrl field first, then common URL field names
        let url = mapping.itemUrl
          ? getItemValue(item, mapping.itemUrl)
          : undefined;
        if (!url) {
          // Fallback: check common URL field names (only strings, not objects)
          const urlCandidates = [item.url, item.link, item.href, item.webUrl];
          for (const candidate of urlCandidates) {
            if (typeof candidate === 'string' && candidate.trim()) {
              url = candidate;
              break;
            }
          }
        }

        return {
          label: safeString(label) || '',
          sublabel: safeString(sublabel),
          image: safeString(image),
          emoji: safeString(emoji),
          icon: safeString(icon) || 'circle',
          url: safeString(url),
        };
      }).filter((item): item is NonNullable<typeof item> => {
        // Filter out null items and items with invalid labels
        return item != null && typeof item.label === 'string' && item.label !== '[object Object]' && item.label !== '[object Array]' && item.label.trim().length > 0;
      });
    }
  }

  // Stats
  if (mapping.statsSource) {
    const statsArray = getArray(output, mapping.statsSource);
    if (statsArray && Array.isArray(statsArray)) {
      result.stats = statsArray.map(stat => {
        if (typeof stat !== 'object' || stat === null) {
          return { value: String(stat), label: '' };
        }

        const value = mapping.statValue
          ? getItemValue(stat, mapping.statValue)
          : null;
        const label = mapping.statLabel
          ? getItemValue(stat, mapping.statLabel)
          : '';
        const emoji = mapping.statEmoji
          ? getItemValue(stat, mapping.statEmoji)
          : undefined;
        const trend = mapping.statTrend
          ? getItemValue(stat, mapping.statTrend)
          : undefined;

        // Helper to safely convert value to string (reject objects/arrays)
        const safeString = (val: any): string | undefined => {
          if (val == null) return undefined;
          if (Array.isArray(val) || (typeof val === 'object' && val.constructor === Object)) {
            return undefined;
          }
          const str = String(val);
          if (str === '[object Object]' || str === '[object Array]') {
            return undefined;
          }
          return str.trim() || undefined;
        };

        return {
          value: safeString(value) || '',
          label: safeString(label) || '',
          emoji: safeString(emoji),
          trend: trend === 'up' || trend === 'down' || trend === 'neutral'
            ? trend
            : undefined,
        };
      });
    }
  }

  // Images
  if (mapping.imagesSource) {
    const imagesArray = getArray(output, mapping.imagesSource);
    if (imagesArray && Array.isArray(imagesArray)) {
      result.images = imagesArray
        .map(img => {
          if (typeof img === 'string') return img.trim();
          if (img && typeof img === 'object') {
            return img.url || img.image || img.imageUrl || img.src || null;
          }
          return null;
        })
        .filter((img): img is string => typeof img === 'string' && img.trim().length > 0);
    } else {
      // Try as single image field
      const imageValue = getValue(output, mapping.imagesSource);
      if (typeof imageValue === 'string' && imageValue.trim()) {
        result.images = [imageValue.trim()];
      }
    }
  }

  return result;
}

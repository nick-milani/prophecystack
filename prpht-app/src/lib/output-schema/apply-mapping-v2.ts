/**
 * Apply Output Mapping V2
 * 
 * Simplified mapping application using template strings.
 * Replaces the complex 723-line applyOutputMapping function.
 */

import type { OutputMappingV2, RenderedOutput } from '../types/output-mapping-v2';
import { resolveTemplate } from './template-resolver';
import { getNestedValue } from '../types/output-mapping';

/**
 * Apply v2 output mapping to data
 */
export function applyMappingV2(
  mapping: OutputMappingV2,
  data: Record<string, any>
): RenderedOutput {
  const result: RenderedOutput = {
    style: mapping.style,
    headline: resolveTemplate(mapping.headline, data),
    preview: resolveTemplate(mapping.preview, data),
    fullContent: resolveTemplate(mapping.fullContent, data),
    items: null,
    stats: null,
    images: null,
  };

  // Resolve items if source specified
  if (mapping.itemsSource) {
    const sourceArray = getNestedValue(data, mapping.itemsSource);
    if (Array.isArray(sourceArray)) {
      result.items = sourceArray.map(item => ({
        label: resolveTemplate(mapping.itemLabel, item) || '',
        sublabel: resolveTemplate(mapping.itemSublabel, item) || undefined,
        image: resolveTemplate(mapping.itemImage, item) || undefined,
        emoji: resolveTemplate(mapping.itemEmoji, item) || undefined,
        icon: resolveTemplate(mapping.itemIcon, item) || undefined,
      })).filter(item => item.label); // Only include items with labels
    }
  }

  // Resolve stats if source specified
  if (mapping.statsSource) {
    const sourceArray = getNestedValue(data, mapping.statsSource);
    if (Array.isArray(sourceArray)) {
      result.stats = sourceArray.map(stat => ({
        value: resolveTemplate(mapping.statValue, stat) || '',
        label: resolveTemplate(mapping.statLabel, stat) || '',
        emoji: resolveTemplate(mapping.statEmoji, stat) || undefined,
        trend: (resolveTemplate(mapping.statTrend, stat) as 'up' | 'down' | 'neutral') || undefined,
      })).filter(stat => stat.value && stat.label);
    }
  }

  // Resolve images if source specified
  if (mapping.imagesSource) {
    const images = getNestedValue(data, mapping.imagesSource);
    if (Array.isArray(images)) {
      result.images = images
        .map((img: any) => {
          if (typeof img === 'string') return img.trim();
          if (img && typeof img === 'object') {
            return img.url || img.image || img.imageUrl || img.src || null;
          }
          return null;
        })
        .filter((img: string | null): img is string => typeof img === 'string' && img.trim().length > 0);
    } else if (typeof images === 'string' && images.trim()) {
      result.images = [images.trim()];
    }
  }

  return result;
}

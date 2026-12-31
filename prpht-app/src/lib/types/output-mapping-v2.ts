/**
 * Output Mapping Types (v2)
 * 
 * Simplified template-based mapping system.
 * Replaces complex segment model with familiar template syntax.
 */

import type { OutputStyle } from './output-mapping';

/**
 * Output Mapping V2 - Template-based
 */
export interface OutputMappingV2 {
  version: 2;
  style: OutputStyle;

  // Universal slots (template strings)
  headline?: string;
  preview?: string;
  fullContent?: string;

  // Items configuration
  itemsSource?: string;      // Field name of array
  itemLabel?: string;        // Template for each item
  itemSublabel?: string;
  itemImage?: string;
  itemEmoji?: string;
  itemIcon?: string;

  // Stats configuration
  statsSource?: string;
  statValue?: string;
  statLabel?: string;
  statEmoji?: string;
  statTrend?: string;

  // Images configuration
  imagesSource?: string;     // Field name of images array
}

/**
 * Rendered output (returned to clients)
 */
export interface RenderedOutput {
  style: OutputStyle;
  headline: string | null;
  preview: string | null;
  fullContent: string | null;
  items: RenderedItem[] | null;
  stats: RenderedStat[] | null;
  images: string[] | null;
}

export interface RenderedItem {
  label: string;
  sublabel?: string;
  image?: string;
  emoji?: string;
  icon?: string;
}

export interface RenderedStat {
  value: string;
  label: string;
  emoji?: string;
  trend?: 'up' | 'down' | 'neutral';
}

/**
 * AI-powered Field Analyzer for Output Style Suggestions
 *
 * Analyzes available fields from prophecy runs to:
 * 1. Suggest the best output style based on data structure
 * 2. Generate intelligent field mappings
 * 3. Provide reasoning for recommendations
 */

import type {
  AvailableField,
  OutputStyle,
  OutputMapping,
  FieldMapping,
  ItemSlotMapping,
  StatSlotMapping,
} from '@/lib/types/output-mapping';

export interface FieldAnalysisResult {
  suggestedStyle: OutputStyle;
  confidence: number; // 0-1
  reasoning: string;
  suggestedMapping: OutputMapping;
  alternativeStyles: Array<{
    style: OutputStyle;
    score: number;
    reasoning: string;
  }>;
}

interface StyleScore {
  style: OutputStyle;
  score: number;
  reasons: string[];
}

/**
 * Analyze available fields and suggest the best output style with mappings
 */
export function analyzeFieldsForStyle(
  fields: AvailableField[],
  userIntent?: string
): FieldAnalysisResult {
  if (!fields || fields.length === 0) {
    return createDefaultResult('text', 'No fields available for analysis');
  }

  // Calculate scores for each style
  const scores: StyleScore[] = [
    scoreTextStyle(fields),
    scoreCarouselStyle(fields),
    scoreListStyle(fields),
    scoreCardsStyle(fields),
    scoreGridStyle(fields),
    scoreStatsStyle(fields),
    scoreSummaryStyle(fields),
  ];

  // Sort by score descending
  scores.sort((a, b) => b.score - a.score);

  const best = scores[0];
  const alternatives = scores.slice(1, 4).filter(s => s.score > 0);

  // Generate mapping for the suggested style
  const suggestedMapping = generateMapping(best.style, fields);

  // Calculate confidence based on score difference
  const confidence = calculateConfidence(scores);

  return {
    suggestedStyle: best.style,
    confidence,
    reasoning: best.reasons.join(' '),
    suggestedMapping,
    alternativeStyles: alternatives.map(s => ({
      style: s.style,
      score: s.score,
      reasoning: s.reasons.join(' '),
    })),
  };
}

/**
 * Score how well the fields fit the "text" style
 * Best for: long-form content, articles, descriptions
 */
function scoreTextStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for headline
  const hasHeadline = fields.some(f =>
    matchesPattern(f, ['headline', 'title', 'subject', 'name'])
  );
  if (hasHeadline) {
    score += 20;
    reasons.push('Has headline field.');
  }

  // Check for long content
  const hasLongContent = fields.some(f =>
    matchesPattern(f, ['content', 'body', 'text', 'description', 'fullContent']) &&
    f.fieldType === 'string'
  );
  if (hasLongContent) {
    score += 30;
    reasons.push('Has long-form content.');
  }

  // Check for preview/summary
  const hasPreview = fields.some(f =>
    matchesPattern(f, ['preview', 'summary', 'excerpt', 'snippet'])
  );
  if (hasPreview) {
    score += 15;
    reasons.push('Has preview text.');
  }

  // Bonus for having _display.type = 'text' or 'message'
  const hasTextDisplayType = fields.some(f =>
    f.fieldPath.includes('_display.type') &&
    (String(f.sampleValue) === 'text' || String(f.sampleValue) === 'message')
  );
  if (hasTextDisplayType) {
    score += 25;
    reasons.push('Display type is text/message.');
  }

  // Penalty for having arrays (suggests list/carousel instead)
  const arrayCount = fields.filter(f => f.fieldType === 'array').length;
  if (arrayCount > 1) {
    score -= 10;
  }

  if (reasons.length === 0) {
    reasons.push('Basic text display for simple output.');
    score += 5; // Minimum score for text as fallback
  }

  return { style: 'text', score: Math.max(0, score), reasons };
}

/**
 * Score how well the fields fit the "carousel" style
 * Best for: image galleries, cards with images, featured items
 */
function scoreCarouselStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for array of items
  const itemsArray = findArrayField(fields, ['items', 'results', 'data', 'entries', 'images']);
  if (itemsArray) {
    score += 25;
    reasons.push('Has array of items.');
  }

  // Check for images
  const hasImages = fields.some(f =>
    matchesPattern(f, ['image', 'photo', 'picture', 'thumbnail', 'url']) &&
    (f.fieldPath.includes('[]') || f.fieldType === 'array')
  );
  if (hasImages) {
    score += 35;
    reasons.push('Has image fields - ideal for carousel.');
  }

  // Check for item labels/titles
  const hasItemLabels = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['label', 'title', 'name'])
  );
  if (hasItemLabels) {
    score += 15;
    reasons.push('Items have labels.');
  }

  // Bonus for _display.type = 'images'
  const hasImagesDisplayType = fields.some(f =>
    f.fieldPath.includes('_display.type') && String(f.sampleValue) === 'images'
  );
  if (hasImagesDisplayType) {
    score += 20;
    reasons.push('Display type is images.');
  }

  return { style: 'carousel', score: Math.max(0, score), reasons };
}

/**
 * Score how well the fields fit the "list" style
 * Best for: simple lists, bullet points, todo items
 */
function scoreListStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for array of items
  const itemsArray = findArrayField(fields, ['items', 'list', 'results', 'data', 'entries']);
  if (itemsArray) {
    score += 25;
    reasons.push('Has array of items.');
  }

  // Check for item labels
  const hasItemLabels = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['label', 'title', 'name', 'text'])
  );
  if (hasItemLabels) {
    score += 20;
    reasons.push('Items have text labels.');
  }

  // Check for icons or emojis
  const hasIcons = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['icon', 'emoji', 'symbol'])
  );
  if (hasIcons) {
    score += 15;
    reasons.push('Items have icons/emojis.');
  }

  // Bonus for _display.type = 'items'
  const hasItemsDisplayType = fields.some(f =>
    f.fieldPath.includes('_display.type') && String(f.sampleValue) === 'items'
  );
  if (hasItemsDisplayType) {
    score += 25;
    reasons.push('Display type is items.');
  }

  // Penalty for images (suggests carousel instead)
  const hasImages = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['image', 'photo'])
  );
  if (hasImages) {
    score -= 10;
  }

  return { style: 'list', score: Math.max(0, score), reasons };
}

/**
 * Score how well the fields fit the "cards" style
 * Best for: detailed items with multiple fields, profiles, products
 */
function scoreCardsStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for array of items
  const itemsArray = findArrayField(fields, ['items', 'results', 'data', 'entries', 'products', 'profiles']);
  if (itemsArray) {
    score += 20;
    reasons.push('Has array of items.');
  }

  // Check for multiple fields per item
  const itemFields = fields.filter(f => f.fieldPath.includes('[]'));
  if (itemFields.length >= 3) {
    score += 25;
    reasons.push('Items have multiple properties - good for cards.');
  }

  // Check for images
  const hasImages = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['image', 'photo', 'avatar'])
  );
  if (hasImages) {
    score += 15;
    reasons.push('Items have images.');
  }

  // Check for sublabels
  const hasSublabels = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['sublabel', 'subtitle', 'description', 'detail'])
  );
  if (hasSublabels) {
    score += 15;
    reasons.push('Items have subtitles/descriptions.');
  }

  return { style: 'cards', score: Math.max(0, score), reasons };
}

/**
 * Score how well the fields fit the "grid" style
 * Best for: compact display of many items, icon grids
 */
function scoreGridStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for array of items
  const itemsArray = findArrayField(fields, ['items', 'results', 'data', 'entries']);
  if (itemsArray) {
    score += 15;
    reasons.push('Has array of items.');
  }

  // Check for item count (grid works well with 4+ items)
  const arrayField = fields.find(f => f.fieldType === 'array');
  if (arrayField?.sampleValue) {
    const match = String(arrayField.sampleValue).match(/\[(\d+) items\]/);
    if (match && parseInt(match[1]) >= 4) {
      score += 20;
      reasons.push('Has multiple items suitable for grid layout.');
    }
  }

  // Check for compact item structure (just label + icon/emoji)
  const itemFields = fields.filter(f => f.fieldPath.includes('[]'));
  if (itemFields.length <= 3 && itemFields.length > 0) {
    score += 15;
    reasons.push('Compact item structure ideal for grid.');
  }

  // Check for icons/emojis
  const hasIcons = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['icon', 'emoji'])
  );
  if (hasIcons) {
    score += 15;
    reasons.push('Items have icons/emojis for visual grid.');
  }

  return { style: 'grid', score: Math.max(0, score), reasons };
}

/**
 * Score how well the fields fit the "stats" style
 * Best for: KPIs, metrics, numbers, dashboards
 */
function scoreStatsStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for number fields
  const numberFields = fields.filter(f => f.fieldType === 'number');
  if (numberFields.length >= 1) {
    score += 25;
    reasons.push('Has numeric values.');
  }

  // Check for stats-like patterns
  const hasStatsPattern = fields.some(f =>
    matchesPattern(f, ['stat', 'metric', 'value', 'count', 'total', 'amount', 'score', 'rate', 'percentage'])
  );
  if (hasStatsPattern) {
    score += 20;
    reasons.push('Has stat/metric fields.');
  }

  // Check for trend indicators
  const hasTrend = fields.some(f =>
    matchesPattern(f, ['trend', 'change', 'delta', 'direction', 'up', 'down'])
  );
  if (hasTrend) {
    score += 15;
    reasons.push('Has trend indicators.');
  }

  // Check for array of stats
  const hasStatsArray = findArrayField(fields, ['stats', 'metrics', 'kpis', 'values']);
  if (hasStatsArray) {
    score += 20;
    reasons.push('Has array of stats/metrics.');
  }

  // Check for value + label pairs
  const hasValueLabel = fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['value'])
  ) && fields.some(f =>
    f.fieldPath.includes('[]') && matchesPattern(f, ['label'])
  );
  if (hasValueLabel) {
    score += 15;
    reasons.push('Has value-label pairs for stat display.');
  }

  return { style: 'stats', score: Math.max(0, score), reasons };
}

/**
 * Score how well the fields fit the "summary" style
 * Best for: mixed content with headline + items + details
 */
function scoreSummaryStyle(fields: AvailableField[]): StyleScore {
  let score = 0;
  const reasons: string[] = [];

  // Check for headline
  const hasHeadline = fields.some(f =>
    matchesPattern(f, ['headline', 'title', 'subject'])
  );
  if (hasHeadline) {
    score += 20;
    reasons.push('Has headline.');
  }

  // Check for both text content AND items
  const hasContent = fields.some(f =>
    matchesPattern(f, ['content', 'body', 'preview', 'description'])
  );
  const hasItems = findArrayField(fields, ['items', 'points', 'highlights', 'keyPoints']);

  if (hasContent && hasItems) {
    score += 30;
    reasons.push('Has both text content and list items - ideal for summary.');
  } else if (hasContent) {
    score += 10;
  } else if (hasItems) {
    score += 10;
  }

  // Check for multiple sections
  const displayFields = fields.filter(f => f.fieldPath.startsWith('_display.'));
  if (displayFields.length >= 3) {
    score += 15;
    reasons.push('Has multiple display sections.');
  }

  return { style: 'summary', score: Math.max(0, score), reasons };
}

/**
 * Generate output mapping for the suggested style
 */
function generateMapping(style: OutputStyle, fields: AvailableField[]): OutputMapping {
  const mapping: OutputMapping = {
    version: 1,
    style,
    slots: {},
    availableFields: fields,
  };

  // Map headline (universal)
  const headlineField = findField(fields, ['headline', 'title', 'subject', 'name']);
  if (headlineField) {
    mapping.slots.headline = createFieldMapping(headlineField);
  }

  // Style-specific mappings
  switch (style) {
    case 'text':
    case 'summary':
      mapTextSlots(mapping, fields);
      break;
    case 'carousel':
    case 'list':
    case 'cards':
    case 'grid':
      mapItemSlots(mapping, fields);
      break;
    case 'stats':
      mapStatsSlots(mapping, fields);
      break;
  }

  return mapping;
}

function mapTextSlots(mapping: OutputMapping, fields: AvailableField[]): void {
  // Map preview
  const previewField = findField(fields, ['preview', 'summary', 'excerpt', 'snippet']);
  if (previewField) {
    mapping.slots.preview = createFieldMapping(previewField);
  }

  // Map full content
  const contentField = findField(fields, ['content', 'body', 'text', 'fullContent', 'message']);
  if (contentField) {
    mapping.slots.fullContent = createFieldMapping(contentField);
  }

  // Map images
  const imagesField = findField(fields, ['images', 'photos', 'pictures']);
  if (imagesField && imagesField.fieldType === 'array') {
    mapping.slots.images = createFieldMapping(imagesField);
  }
}

function mapItemSlots(mapping: OutputMapping, fields: AvailableField[]): void {
  // Find the main array field
  const itemsArray = findArrayField(fields, ['items', 'results', 'data', 'entries', 'list']);
  if (!itemsArray) return;

  const basePath = itemsArray.fieldPath;

  // Create item mapping
  const itemMapping: ItemSlotMapping = {
    label: createFieldMapping({
      ...itemsArray,
      fieldPath: `${basePath}[].label`,
    }),
  };

  // Find label field
  const labelField = fields.find(f =>
    f.fieldPath.startsWith(`${basePath}[].`) &&
    matchesPattern(f, ['label', 'title', 'name', 'text'])
  );
  if (labelField) {
    itemMapping.label = createFieldMapping(labelField);
  }

  // Find sublabel
  const sublabelField = fields.find(f =>
    f.fieldPath.startsWith(`${basePath}[].`) &&
    matchesPattern(f, ['sublabel', 'subtitle', 'description', 'detail'])
  );
  if (sublabelField) {
    itemMapping.sublabel = createFieldMapping(sublabelField);
  }

  // Find icon
  const iconField = fields.find(f =>
    f.fieldPath.startsWith(`${basePath}[].`) &&
    matchesPattern(f, ['icon'])
  );
  if (iconField) {
    itemMapping.icon = createFieldMapping(iconField);
  }

  // Find emoji
  const emojiField = fields.find(f =>
    f.fieldPath.startsWith(`${basePath}[].`) &&
    matchesPattern(f, ['emoji'])
  );
  if (emojiField) {
    itemMapping.emoji = createFieldMapping(emojiField);
  }

  // Find image
  const imageField = fields.find(f =>
    f.fieldPath.startsWith(`${basePath}[].`) &&
    matchesPattern(f, ['image', 'photo', 'picture', 'thumbnail', 'url'])
  );
  if (imageField) {
    itemMapping.image = createFieldMapping(imageField);
  }

  mapping.slots.items = [itemMapping];
}

function mapStatsSlots(mapping: OutputMapping, fields: AvailableField[]): void {
  // Find the main stats array
  const statsArray = findArrayField(fields, ['stats', 'metrics', 'values', 'kpis']);

  if (statsArray) {
    const basePath = statsArray.fieldPath;

    // Find value field
    const valueField = fields.find(f =>
      f.fieldPath.startsWith(`${basePath}[].`) &&
      matchesPattern(f, ['value', 'amount', 'count', 'total'])
    );

    // Find label field
    const labelField = fields.find(f =>
      f.fieldPath.startsWith(`${basePath}[].`) &&
      matchesPattern(f, ['label', 'name', 'title'])
    );

    if (valueField && labelField) {
      const statMapping: StatSlotMapping = {
        value: createFieldMapping(valueField),
        label: createFieldMapping(labelField),
      };

      // Find emoji
      const emojiField = fields.find(f =>
        f.fieldPath.startsWith(`${basePath}[].`) &&
        matchesPattern(f, ['emoji', 'icon'])
      );
      if (emojiField) {
        statMapping.emoji = createFieldMapping(emojiField);
      }

      // Find trend
      const trendField = fields.find(f =>
        f.fieldPath.startsWith(`${basePath}[].`) &&
        matchesPattern(f, ['trend', 'change', 'direction'])
      );
      if (trendField) {
        statMapping.trend = createFieldMapping(trendField);
      }

      mapping.slots.stats = [statMapping];
    }
  } else {
    // No stats array - look for individual stat fields
    const valueFields = fields.filter(f =>
      f.fieldType === 'number' || matchesPattern(f, ['value', 'count', 'total', 'amount'])
    );

    if (valueFields.length > 0) {
      mapping.slots.stats = valueFields.slice(0, 4).map(vf => ({
        value: createFieldMapping(vf),
        label: {
          source: 'static' as const,
          fieldPath: vf.label,
        },
      }));
    }
  }
}

// Helper functions

function matchesPattern(field: AvailableField, patterns: string[]): boolean {
  const path = field.fieldPath.toLowerCase();
  const label = field.label.toLowerCase();

  return patterns.some(pattern => {
    const p = pattern.toLowerCase();
    return path.includes(p) || label.includes(p);
  });
}

function findField(fields: AvailableField[], patterns: string[]): AvailableField | undefined {
  for (const pattern of patterns) {
    const field = fields.find(f =>
      f.fieldPath.toLowerCase().includes(pattern.toLowerCase()) ||
      f.label.toLowerCase().includes(pattern.toLowerCase())
    );
    if (field) return field;
  }
  return undefined;
}

function findArrayField(fields: AvailableField[], patterns: string[]): AvailableField | undefined {
  for (const pattern of patterns) {
    const field = fields.find(f =>
      f.fieldType === 'array' &&
      (f.fieldPath.toLowerCase().includes(pattern.toLowerCase()) ||
        f.label.toLowerCase().includes(pattern.toLowerCase()))
    );
    if (field) return field;
  }
  // Fallback to any array field
  return fields.find(f => f.fieldType === 'array');
}

function createFieldMapping(field: AvailableField): FieldMapping {
  return {
    source: field.source,
    stepId: field.stepId,
    stepName: field.stepName,
    fieldPath: field.fieldPath,
  };
}

function calculateConfidence(scores: StyleScore[]): number {
  if (scores.length < 2) return 1;

  const best = scores[0].score;
  const second = scores[1].score;

  if (best === 0) return 0;

  // Higher confidence when there's a clear winner
  const gap = (best - second) / best;
  return Math.min(0.5 + gap * 0.5, 1);
}

function createDefaultResult(style: OutputStyle, reason: string): FieldAnalysisResult {
  return {
    suggestedStyle: style,
    confidence: 0.3,
    reasoning: reason,
    suggestedMapping: {
      version: 1,
      style,
      slots: {},
    },
    alternativeStyles: [],
  };
}

/**
 * Shared utility for parsing prophecy run outputs into displayable content
 * 
 * GENERIC FRAMEWORK:
 * - Any step can output a `_display` object following the Display Protocol
 * - This parser finds the MOST MEANINGFUL display output from all steps
 * - Falls back to intelligent extraction heuristics for backwards compatibility
 * - Works for both mobile (template-generated) and desktop (user-written) prophecies
 */

export interface ExtractedContent {
  headline: string;
  preview: string | null;
  fullContent: string | null;
  resultType: 'text' | 'message' | 'items' | 'images' | 'data' | 'error';
  items: Array<{ icon: string; emoji?: string; label: string; sublabel?: string; image?: string }> | null;
  images: string[] | null;
  stats: Array<{ value: string; label: string; emoji?: string; trend?: 'up' | 'down' | 'neutral' }> | null;
  deliveredTo: string | null;
  deliveryNote: string | null;
}

interface DisplayObject {
  type?: string;
  headline?: string;
  preview?: string;
  content?: string;
  fullContent?: string;
  items?: any[];
  cards?: any[]; // Carousel cards format: { image, title, subtitle, footer }
  images?: string[];
  stats?: any[]; // Stats for stats output style
  statistics?: any[]; // Alias for stats
  deliveredTo?: string | null;
  deliveryNote?: string | null;
}

/**
 * Check if a string looks like raw JSON (starts with { or [)
 */
function looksLikeJson(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  return (trimmed.startsWith('{') && trimmed.endsWith('}')) || 
         (trimmed.startsWith('[') && trimmed.endsWith(']'));
}

/**
 * Try to extract display content from a JSON string
 * Returns the display object if found, null otherwise
 */
function tryExtractDisplayFromJsonString(text: string): DisplayObject | null {
  if (!looksLikeJson(text)) return null;
  
  try {
    const parsed = JSON.parse(text);
    // Check for _display at root
    if (parsed._display && typeof parsed._display === 'object') {
      return parsed._display as DisplayObject;
    }
    // Check if the parsed object IS a display object
    if (parsed.headline || parsed.items || parsed.type) {
      return parsed as DisplayObject;
    }
  } catch {
    // Not valid JSON, ignore
  }
  return null;
}

/**
 * Sanitize text to remove/fix NaN, undefined, null literals
 * and other malformed content for clean display
 */
function sanitizeText(text: string | null | undefined): string | null {
  if (!text || typeof text !== 'string') return null;
  
  // If this looks like raw JSON, don't sanitize it - it should be parsed instead
  // Return null so the caller knows this isn't display-ready text
  if (looksLikeJson(text)) {
    return null;
  }
  
  // Remove or replace common error patterns
  let sanitized = text
    // NaN patterns: "NaN%", "NaN", "(NaN%)", etc.
    .replace(/\bNaN%?/gi, '--')
    .replace(/\(NaN%?\)/gi, '')
    .replace(/\+?-?NaN/gi, '--')
    // undefined/null literals that leaked into strings
    .replace(/\bundefined\b/gi, '--')
    .replace(/\bnull\b/gi, '--')
    // Infinity
    .replace(/\bInfinity\b/gi, '∞')
    .replace(/\b-Infinity\b/gi, '-∞')
    // Empty parentheses left over from replacements
    .replace(/\(\s*\)/g, '')
    .replace(/\(\s*--\s*\)/g, '')
    // Double dashes with nothing around them
    .replace(/--\s*--/g, '--')
    // Clean up extra whitespace
    .replace(/\s+/g, ' ')
    .trim();
  
  // If we're left with nothing meaningful, return null
  if (!sanitized || sanitized === '--' || sanitized === '()') {
    return null;
  }
  
  return sanitized;
}

/**
 * Score a display object by how much useful content it has
 * Higher score = more meaningful content to show the user
 */
function scoreDisplay(display: DisplayObject | null): number {
  if (!display) return 0;
  
  let score = 0;
  
  // Items are most valuable - they show rich list content
  if (display.items && Array.isArray(display.items) && display.items.length > 0) {
    score += 100 + display.items.length * 10;
  }
  
  // Cards (for carousel) are also very valuable
  if (display.cards && Array.isArray(display.cards) && display.cards.length > 0) {
    score += 100 + display.cards.length * 10;
  }
  
  // Images are valuable
  if (display.images && Array.isArray(display.images) && display.images.length > 0) {
    score += 80 + display.images.length * 5;
  }
  
  // Full content is valuable
  if (display.content || display.fullContent) {
    const content = display.content || display.fullContent || '';
    score += 50 + Math.min(content.length / 10, 30);
  }
  
  // Preview adds value
  if (display.preview) {
    score += 20 + Math.min(display.preview.length / 5, 20);
  }
  
  // Headline is baseline
  if (display.headline) {
    score += 10;
  }
  
  // HEAVILY penalize "notification sent" type displays - they're delivery confirmation, not content
  // These should almost never be selected unless there's no other content
  if (display.deliveredTo || 
      (display.headline && /sent|delivered|notified|notification|push notification|sms sent|email sent/i.test(display.headline))) {
    score -= 200; // Much heavier penalty - should almost always lose
  }
  
  // Penalize generic/fallback headlines that don't contain actual content
  if (display.headline && /run completed|analysis complete|monitoring|execution complete|step completed/i.test(display.headline)) {
    score -= 100; // Heavy penalty for generic status messages
  }
  
  // Additional check: if this looks like a notification step output, heavily penalize
  // Notification steps often have "deliveredTo" or mention delivery channels
  if (display.headline && (
      /notification.*sent|sent.*notification|delivered.*successfully|message.*delivered/i.test(display.headline) ||
      (display.deliveredTo && !display.content && !display.preview && !display.items?.length && !display.images?.length)
    )) {
    score -= 150; // Extra penalty for pure notification outputs
  }
  
  return score;
}

/**
 * Extract display object from any data structure
 * Recursively searches for _display objects
 * Also tries to parse JSON strings that might contain display data
 */
function findDisplayObjects(data: any, depth = 0): DisplayObject[] {
  if (!data || depth > 5) return [];
  
  // If data is a string, try to parse it as JSON
  if (typeof data === 'string') {
    const extracted = tryExtractDisplayFromJsonString(data);
    if (extracted) return [extracted];
    return [];
  }
  
  if (typeof data !== 'object') return [];
  
  const displays: DisplayObject[] = [];
  
  // Direct _display property
  if (data._display && typeof data._display === 'object') {
    displays.push(data._display);
  }
  
  // Check if the object itself looks like a display object
  if (data.headline && (data.type || data.items || data.content || data.preview)) {
    displays.push(data);
  }
  
  // Recurse into nested objects (but not arrays of primitives)
  for (const key of Object.keys(data)) {
    if (key === '_display') continue; // Already handled
    const value = data[key];
    
    // Try to parse string values as JSON
    if (typeof value === 'string') {
      const extracted = tryExtractDisplayFromJsonString(value);
      if (extracted) {
        displays.push(extracted);
        continue;
      }
    }
    
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      displays.push(...findDisplayObjects(value, depth + 1));
    }
  }
  
  return displays;
}

/**
 * Convert a DisplayObject to ExtractedContent with sanitization
 */
function displayToExtracted(display: DisplayObject): ExtractedContent {
  // Sanitize all text fields to clean up NaN, undefined, etc.
  const sanitizedHeadline = sanitizeText(display.headline);
  const sanitizedPreview = sanitizeText(display.preview);
  const sanitizedContent = sanitizeText(display.content || display.fullContent);
  
  const result: ExtractedContent = {
    headline: sanitizedHeadline || 'Run completed',
    preview: sanitizedPreview,
    fullContent: sanitizedContent,
    resultType: (display.type as ExtractedContent['resultType']) || 'text',
    items: null,
    images: null,
    stats: null,
    deliveredTo: display.deliveredTo || null,
    deliveryNote: sanitizeText(display.deliveryNote) || null,
  };
  
  // Handle cards format (for carousel) - convert to items
  if (display.cards && Array.isArray(display.cards) && display.cards.length > 0) {
    result.items = display.cards.map((card: any) => ({
      icon: 'photo', // Default icon for cards with images
      emoji: undefined,
      label: sanitizeText(card.title || card.name || String(card)) || 'Item',
      sublabel: sanitizeText(card.subtitle || card.footer || card.description) || undefined,
      image: typeof card.image === 'string' && card.image.trim() ? card.image.trim() : undefined,
    }));
    result.resultType = 'items';
  } else if (display.items && Array.isArray(display.items)) {
    result.items = display.items.map((item: any) => ({
      icon: item.icon || 'circle.fill',
      emoji: item.emoji,
      // Sanitize item labels and sublabels too
      label: sanitizeText(item.label || item.name || String(item)) || 'Item',
      sublabel: sanitizeText(item.sublabel || item.description) || undefined,
      image: typeof item.image === 'string' && item.image.trim() ? item.image.trim() : undefined,
    }));
    result.resultType = 'items';
  }
  
  if (display.images && Array.isArray(display.images)) {
    result.images = display.images.filter(img => typeof img === 'string' && img.trim());
    if (result.images.length > 0 && !result.items) {
      result.resultType = 'images';
    }
  }

  // Extract stats (for stats output style)
  const statsArray = display.stats || display.statistics;
  if (statsArray && Array.isArray(statsArray) && statsArray.length > 0) {
    result.stats = statsArray.map((stat: any) => ({
      value: sanitizeText(stat.value || stat.number || String(stat)) || '--',
      label: sanitizeText(stat.label || stat.name || 'Stat') || 'Stat',
      emoji: typeof stat.emoji === 'string' ? stat.emoji : undefined,
      trend: stat.trend === 'up' || stat.trend === 'down' || stat.trend === 'neutral' 
        ? stat.trend 
        : undefined,
    }));
    if (result.stats.length > 0 && !result.items) {
      result.resultType = 'data'; // Stats are a type of data display
    }
  }

  return result;
}

export function extractRunContent(
  outputs: Record<string, any> | null,
  steps: any[] | null
): ExtractedContent {
  const defaultResult: ExtractedContent = {
    headline: 'Run completed',
    preview: null,
    fullContent: null,
    resultType: 'text',
    items: null,
    images: null,
    stats: null,
    deliveredTo: null,
    deliveryNote: null,
  };

  // Collect ALL display objects from all sources
  const allDisplays: { display: DisplayObject; source: string }[] = [];
  
  // 1. Search the main outputs object
  if (outputs) {
    const outputDisplays = findDisplayObjects(outputs);
    for (const d of outputDisplays) {
      allDisplays.push({ display: d, source: 'outputs' });
    }
  }
  
  // 2. Search each step's output
  if (steps?.length) {
    for (const step of steps) {
      if (step.outputData) {
        const stepDisplays = findDisplayObjects(step.outputData);
        for (const d of stepDisplays) {
          allDisplays.push({ display: d, source: `step:${step.stepName || step.name || 'unknown'}` });
        }
      }
    }
  }
  
  // Debug logging for troubleshooting
  if (allDisplays.length > 0) {
    console.log(`[OutputParser] Found ${allDisplays.length} display objects:`, 
      allDisplays.map(d => ({
        source: d.source,
        type: d.display.type,
        hasItems: !!d.display.items?.length,
        itemCount: d.display.items?.length || 0,
        headline: d.display.headline?.slice(0, 50)
      }))
    );
  }
  
  // 3. If we found display objects, pick the BEST one
  if (allDisplays.length > 0) {
    // Score each display and pick the highest
    let bestDisplay: DisplayObject | null = null;
    let bestScore = -Infinity;
    let bestSource = '';
    
    for (const { display, source } of allDisplays) {
      const score = scoreDisplay(display);
      
      // Additional filtering: reject notification/delivery displays unless they're the ONLY option
      const isNotificationDisplay = display.deliveredTo || 
        (display.headline && /sent|delivered|notified|notification/i.test(display.headline));
      
      // Only consider notification displays if score is still positive AND it's the only option
      // Otherwise, skip them entirely
      if (isNotificationDisplay && allDisplays.length > 1) {
        console.log(`[OutputParser] Skipping notification display from "${source}" (score: ${score}) - preferring actual content`);
        continue;
      }
      
      if (score > bestScore) {
        bestScore = score;
        bestDisplay = display;
        bestSource = source;
      }
    }
    
    // Only use the best display if it has a positive score (meaningful content)
    // OR if it's the only option (even if it's a notification)
    if (bestDisplay && (bestScore > 0 || allDisplays.length === 1)) {
      console.log(`[OutputParser] Selected display from "${bestSource}" with score ${bestScore}:`, {
        type: bestDisplay.type,
        hasItems: !!bestDisplay.items?.length,
        headline: bestDisplay.headline,
        isNotification: !!(bestDisplay.deliveredTo || (bestDisplay.headline && /sent|delivered|notified/i.test(bestDisplay.headline)))
      });
      return displayToExtracted(bestDisplay);
    } else if (bestDisplay && bestScore <= 0) {
      // If the best we found is still not meaningful, fall through to legacy extraction
      console.log(`[OutputParser] Best display has negative score (${bestScore}), falling back to legacy extraction`);
    }
  }
  
  // 4. LEGACY FALLBACK: Use heuristics for old prophecies without _display
  // All legacy outputs are sanitized through sanitizeText()
  if (outputs) {
    // Check for message/SMS content (Text Mom, etc.)
    if (outputs.messageSent || outputs.smsContent || outputs.textContent) {
      const message = outputs.messageSent || outputs.smsContent || outputs.textContent;
      if (typeof message === 'string') {
        return {
          ...defaultResult,
          headline: '💬 Message sent',
          preview: sanitizeText(message),
          fullContent: sanitizeText(message),
          resultType: 'message',
          deliveredTo: sanitizeText(outputs.recipient as string || outputs.phone as string) || 'SMS',
        };
      }
    }

    // Check for email content
    if (outputs.emailSent || outputs.emailContent || outputs.emailBody) {
      const email = outputs.emailSent || outputs.emailContent || outputs.emailBody;
      if (typeof email === 'string') {
        const sanitizedEmail = sanitizeText(email);
        return {
          ...defaultResult,
          headline: sanitizeText(outputs.subject as string) || '📧 Email sent',
          preview: sanitizedEmail?.slice(0, 200) || null,
          fullContent: sanitizedEmail,
          resultType: 'text',
          deliveredTo: sanitizeText(outputs.to as string || outputs.recipient as string) || 'email',
        };
      }
    }

    // Check for generated images
    if (outputs.images || outputs.imageUrls) {
      const images = outputs.images || outputs.imageUrls;
      if (Array.isArray(images) && images.length > 0) {
        const validImages = images.filter(img => typeof img === 'string' && img.trim());
        if (validImages.length > 0) {
          return {
            ...defaultResult,
            headline: `🖼️ ${validImages.length} image${validImages.length > 1 ? 's' : ''} generated`,
            images: validImages,
            resultType: 'images',
          };
        }
      }
    }

    // Check for items/list output
    if (outputs.items && Array.isArray(outputs.items)) {
      return {
        ...defaultResult,
        headline: sanitizeText(outputs.summary as string || outputs.headline as string) || `${outputs.items.length} items`,
        items: outputs.items.map((item: any) => ({
          icon: item.icon || 'circle.fill',
          emoji: item.emoji,
          label: sanitizeText(item.label || item.name || String(item)) || 'Item',
          sublabel: sanitizeText(item.sublabel || item.description) || undefined,
        })),
        resultType: 'items',
      };
    }

    // Check for weather/outfit data
    if (outputs.weather || outputs.temperature) {
      const temp = outputs.temperature || (outputs.weather as any)?.temperature;
      const conditions = outputs.conditions || (outputs.weather as any)?.conditions;
      const safeTemp = temp && !isNaN(temp) ? temp : null;
      const result: ExtractedContent = {
        ...defaultResult,
        headline: sanitizeText(`${safeTemp ? safeTemp + '°' : ''} ${conditions || 'Weather data'}`.trim()) || 'Weather data',
      };
      if (outputs.outfit && Array.isArray(outputs.outfit)) {
        result.items = outputs.outfit.map((item: any) => ({
          icon: item.icon || 'tshirt.fill',
          emoji: item.emoji || '👕',
          label: sanitizeText(item.name || item.label || String(item)) || 'Item',
          sublabel: sanitizeText(item.reason) || undefined,
        }));
        result.resultType = 'items';
      }
      return result;
    }

    // Check for spending/financial data
    if (outputs.spending || outputs.transactions || outputs.total) {
      const total = outputs.total || outputs.spending?.total;
      const safeTotal = total && !isNaN(total) ? total : null;
      const result: ExtractedContent = {
        ...defaultResult,
        headline: safeTotal ? `$${safeTotal} spent` : 'Spending summary',
        fullContent: sanitizeText(outputs.roast as string || outputs.summary as string),
      };
      if (outputs.categories && Array.isArray(outputs.categories)) {
        result.items = outputs.categories.map((cat: any) => {
          const amount = cat.amount || cat.total || 0;
          const safeAmount = isNaN(amount) ? 0 : amount;
          return {
            icon: cat.icon || 'dollarsign.circle.fill',
            emoji: cat.emoji || '💵',
            label: `$${safeAmount}`,
            sublabel: sanitizeText(cat.name || cat.category) || undefined,
          };
        });
        result.resultType = 'items';
      }
      return result;
    }

    // Check for summary/output text
    if (typeof outputs.output === 'string') {
      // First, try to parse as JSON - AI might have returned a JSON string
      const extractedFromJson = tryExtractDisplayFromJsonString(outputs.output);
      if (extractedFromJson) {
        return displayToExtracted(extractedFromJson);
      }
      
      const sanitizedOutput = sanitizeText(outputs.output);
      if (sanitizedOutput) {
        const lines = sanitizedOutput.split('\n');
        const firstLine = lines[0];
        
        if (sanitizedOutput.length < 300 && lines.length <= 3) {
          return {
            ...defaultResult,
            headline: '💬 Message sent',
            preview: sanitizedOutput,
            fullContent: sanitizedOutput,
            resultType: 'message',
            deliveredTo: sanitizeText(outputs.recipient as string || outputs.to as string),
          };
        } else {
          return {
            ...defaultResult,
            headline: firstLine.length > 60 ? firstLine.slice(0, 57) + '...' : firstLine,
            preview: lines.slice(1, 5).join('\n') || null,
            fullContent: sanitizedOutput,
            resultType: 'text',
          };
        }
      }
    }

    if (typeof outputs.summary === 'string') {
      const sanitizedSummary = sanitizeText(outputs.summary);
      if (sanitizedSummary) {
        return {
          ...defaultResult,
          headline: sanitizedSummary,
          preview: sanitizeText(outputs.details as string),
          resultType: 'text',
        };
      }
    }

    if (typeof outputs.message === 'string') {
      const sanitizedMessage = sanitizeText(outputs.message);
      if (sanitizedMessage) {
        return {
          ...defaultResult,
          headline: sanitizedMessage,
          resultType: 'text',
        };
      }
    }
  }

  // 5. Last resort: check steps for ANY output we can display
  if (steps?.length) {
    for (let i = steps.length - 1; i >= 0; i--) {
      const step = steps[i];
      if (step.outputData && typeof step.outputData === 'object') {
        const stepOutput = step.outputData as Record<string, unknown>;
        
        // Look for common output patterns (all sanitized)
        if (typeof stepOutput.summary === 'string') {
          // Try parsing as JSON first
          const extractedFromJson = tryExtractDisplayFromJsonString(stepOutput.summary);
          if (extractedFromJson) {
            return displayToExtracted(extractedFromJson);
          }
          const sanitizedSummary = sanitizeText(stepOutput.summary);
          if (sanitizedSummary) {
            return {
              ...defaultResult,
              headline: sanitizedSummary,
              preview: sanitizeText(stepOutput.details as string),
            };
          }
        }
        if (typeof stepOutput.message === 'string') {
          // Try parsing as JSON first
          const extractedFromJson = tryExtractDisplayFromJsonString(stepOutput.message);
          if (extractedFromJson) {
            return displayToExtracted(extractedFromJson);
          }
          const sanitizedMessage = sanitizeText(stepOutput.message);
          if (sanitizedMessage) {
            return {
              ...defaultResult,
              headline: sanitizedMessage,
            };
          }
        }
        if (typeof stepOutput.output === 'string') {
          // Try parsing as JSON first
          const extractedFromJson = tryExtractDisplayFromJsonString(stepOutput.output);
          if (extractedFromJson) {
            return displayToExtracted(extractedFromJson);
          }
          const sanitizedOutput = sanitizeText(stepOutput.output);
          if (sanitizedOutput) {
            return {
              ...defaultResult,
              headline: sanitizedOutput.slice(0, 60),
              fullContent: sanitizedOutput,
            };
          }
        }
        
        // Smart extraction from any object structure (desktop prophecy fallback)
        const extracted = extractFromGenericObject(stepOutput, step.stepName);
        if (extracted) {
          return extracted;
        }
      }
    }
  }

  return defaultResult;
}

/**
 * Extract display content from any generic object structure
 * This handles desktop prophecy outputs that don't follow the _display protocol
 */
function extractFromGenericObject(
  obj: Record<string, unknown>,
  stepName?: string
): ExtractedContent | null {
  if (!obj || typeof obj !== 'object') return null;
  
  const result: ExtractedContent = {
    headline: 'Run completed',
    preview: null,
    fullContent: null,
    resultType: 'data',
    items: null,
    stats: null,
    images: null,
    deliveredTo: null,
    deliveryNote: null,
  };
  
  // Track what we found for scoring
  let foundUsefulContent = false;
  
  // Priority 1: Look for arrays that could be items
  for (const [key, value] of Object.entries(obj)) {
    if (Array.isArray(value) && value.length > 0) {
      const firstItem = value[0];
      
      // Check if it's an array of objects we can display
      if (typeof firstItem === 'object' && firstItem !== null) {
        const items: ExtractedContent['items'] = [];
        
        for (const item of value.slice(0, 10)) { // Limit to 10 items
          if (typeof item !== 'object' || item === null) continue;
          const itemObj = item as Record<string, unknown>;
          
          // Find the best label/sublabel from the object
          const label = findBestField(itemObj, ['name', 'title', 'label', 'text', 'content', 'value', 'symbol']) || 
                       JSON.stringify(item).slice(0, 50);
          const sublabel = findBestField(itemObj, ['description', 'subtitle', 'sublabel', 'detail', 'status', 'price', 'amount']);
          const emoji = findBestField(itemObj, ['emoji', 'icon']);
          
          items.push({
            icon: 'circle.fill',
            emoji: typeof emoji === 'string' ? emoji : undefined,
            label: sanitizeText(String(label)) || 'Item',
            sublabel: sublabel ? sanitizeText(String(sublabel)) || undefined : undefined,
          });
        }
        
        if (items.length > 0) {
          result.items = items;
          result.resultType = 'items';
          result.headline = sanitizeText(
            findBestField(obj, ['title', 'summary', 'headline', 'message']) as string
          ) || `${items.length} ${key.replace(/([A-Z])/g, ' $1').toLowerCase().trim()}`;
          foundUsefulContent = true;
          break;
        }
      }
      
      // Array of strings
      if (typeof firstItem === 'string') {
        result.items = value.slice(0, 10).map((item: string) => ({
          icon: 'circle.fill',
          label: sanitizeText(String(item)) || 'Item',
        }));
        result.resultType = 'items';
        result.headline = `${value.length} ${key}`;
        foundUsefulContent = true;
        break;
      }
    }
  }
  
  // Priority 2: Look for string content
  if (!foundUsefulContent) {
    const bestTextField = findBestField(obj, [
      'result', 'response', 'text', 'content', 'body', 'data',
      'analysis', 'report', 'answer', 'commentary', 'roast',
      'digest', 'briefing', 'alert'
    ]);
    
    if (typeof bestTextField === 'string' && bestTextField.length > 0) {
      const sanitized = sanitizeText(bestTextField);
      if (sanitized) {
        result.fullContent = sanitized;
        result.preview = sanitized.length > 200 ? sanitized.slice(0, 200) + '...' : sanitized;
        
        // Extract first line for headline
        const firstLine = sanitized.split('\n')[0];
        result.headline = firstLine.length > 60 ? firstLine.slice(0, 57) + '...' : firstLine;
        result.resultType = 'text';
        foundUsefulContent = true;
      }
    }
  }
  
  // Priority 3: Look for numeric results (e.g., price, count, total)
  if (!foundUsefulContent) {
    const numericFields = Object.entries(obj).filter(([_, v]) => typeof v === 'number' && !isNaN(v as number));
    
    if (numericFields.length > 0) {
      const items: ExtractedContent['items'] = numericFields.slice(0, 6).map(([key, value]) => {
        const numValue = value as number;
        const formatted = key.toLowerCase().includes('price') || key.toLowerCase().includes('amount') || key.toLowerCase().includes('cost')
          ? `$${numValue.toFixed(2)}`
          : key.toLowerCase().includes('percent')
            ? `${numValue.toFixed(1)}%`
            : numValue.toLocaleString();
        
        return {
          icon: 'chart.bar.fill',
          label: formatted,
          sublabel: key.replace(/([A-Z])/g, ' $1').toLowerCase().trim(),
        };
      });
      
      if (items.length > 0) {
        result.items = items;
        result.resultType = 'data';
        result.headline = stepName ? `${stepName} results` : 'Data results';
        foundUsefulContent = true;
      }
    }
  }
  
  // Priority 4: Create summary from object keys
  if (!foundUsefulContent) {
    const keys = Object.keys(obj).filter(k => !k.startsWith('_'));
    if (keys.length > 0 && keys.length <= 8) {
      const items: ExtractedContent['items'] = [];
      
      for (const key of keys.slice(0, 6)) {
        const value = obj[key];
        if (value === null || value === undefined) continue;
        
        let displayValue = '';
        if (typeof value === 'string') {
          displayValue = value.length > 50 ? value.slice(0, 47) + '...' : value;
        } else if (typeof value === 'number') {
          displayValue = value.toLocaleString();
        } else if (typeof value === 'boolean') {
          displayValue = value ? '✓ Yes' : '✗ No';
        } else if (Array.isArray(value)) {
          displayValue = `${value.length} items`;
        } else {
          displayValue = 'Object';
        }
        
        const sanitizedValue = sanitizeText(displayValue);
        if (sanitizedValue) {
          items.push({
            icon: 'info.circle.fill',
            label: sanitizedValue,
            sublabel: key.replace(/([A-Z])/g, ' $1').toLowerCase().trim(),
          });
        }
      }
      
      if (items.length > 0) {
        result.items = items;
        result.resultType = 'data';
        result.headline = stepName ? `${stepName} completed` : 'Run completed';
        foundUsefulContent = true;
      }
    }
  }
  
  return foundUsefulContent ? result : null;
}

/**
 * Find the best field value from an object given priority field names
 */
function findBestField(obj: Record<string, unknown>, fieldNames: string[]): unknown {
  // First try exact matches
  for (const name of fieldNames) {
    if (obj[name] !== undefined && obj[name] !== null && obj[name] !== '') {
      return obj[name];
    }
  }
  
  // Then try case-insensitive matches
  const lowerKeys = Object.keys(obj).reduce((acc, k) => {
    acc[k.toLowerCase()] = k;
    return acc;
  }, {} as Record<string, string>);
  
  for (const name of fieldNames) {
    const actualKey = lowerKeys[name.toLowerCase()];
    if (actualKey && obj[actualKey] !== undefined && obj[actualKey] !== null && obj[actualKey] !== '') {
      return obj[actualKey];
    }
  }
  
  return undefined;
}

/**
 * Suggest Output Style
 * 
 * Analyzes prophecy intent and steps to automatically determine
 * the best output style at creation time (before any runs).
 */

export type OutputStyle = 'text' | 'list' | 'carousel' | 'cards' | 'grid' | 'stats' | 'summary';

interface StepInfo {
  stepName: string;
  description?: string;
  code?: string;
  type?: string;
}

/**
 * Analyze prophecy and suggest output style based on intent
 */
export function suggestOutputStyle(
  name: string,
  description: string,
  steps: StepInfo[]
): OutputStyle {
  const text = `${name} ${description} ${steps.map(s => `${s.stepName} ${s.description || ''} ${s.code || ''}`).join(' ')}`.toLowerCase();

  // Check for stats/metrics indicators
  if (
    text.includes('stat') ||
    text.includes('metric') ||
    text.includes('kpi') ||
    text.includes('dashboard') ||
    text.includes('number') ||
    text.includes('count') ||
    text.includes('revenue') ||
    text.includes('sales') ||
    text.includes('analytics')
  ) {
    return 'stats';
  }

  // Check for list/array indicators
  if (
    text.includes('list') ||
    text.includes('items') ||
    text.includes('tasks') ||
    text.includes('issues') ||
    text.includes('todos') ||
    text.includes('cards') ||
    text.includes('results') ||
    text.includes('entries') ||
    text.includes('records') ||
    text.includes('collection') ||
    text.includes('array') ||
    text.includes('multiple') ||
    text.includes('several') ||
    text.includes('many')
  ) {
    // Check if it's specifically carousel (swipeable, gallery, photos)
    if (
      text.includes('carousel') ||
      text.includes('gallery') ||
      text.includes('photos') ||
      text.includes('images') ||
      text.includes('swipe') ||
      text.includes('slide')
    ) {
      return 'carousel';
    }
    
    // Check if it's cards (visual cards with images)
    if (
      text.includes('card') ||
      text.includes('product') ||
      text.includes('item') && (text.includes('image') || text.includes('photo'))
    ) {
      return 'cards';
    }
    
    // Default to list for array-like content
    return 'list';
  }

  // Check for image indicators
  if (
    text.includes('image') ||
    text.includes('photo') ||
    text.includes('picture') ||
    text.includes('gallery') ||
    text.includes('visual')
  ) {
    return 'carousel';
  }

  // Check for summary/digest indicators
  if (
    text.includes('summary') ||
    text.includes('digest') ||
    text.includes('brief') ||
    text.includes('report') ||
    text.includes('newsletter') ||
    text.includes('roundup')
  ) {
    return 'summary';
  }

  // Default to text for everything else
  return 'text';
}

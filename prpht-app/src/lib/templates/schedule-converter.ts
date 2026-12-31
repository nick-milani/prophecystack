/**
 * Converts user-friendly schedule values to cron expressions.
 * This ensures a consistent schedule format regardless of how the user specifies timing.
 */

// Map of human-readable schedule values to cron expressions
const SCHEDULE_MAPPINGS: Record<string, string> = {
  // Day-of-week schedules (format: day_time)
  'sunday_9am': '0 9 * * 0',
  'sunday_10am': '0 10 * * 0',
  'monday_8am': '0 8 * * 1',
  'monday_9am': '0 9 * * 1',
  'tuesday_8am': '0 8 * * 2',
  'wednesday_8am': '0 8 * * 3',
  'thursday_8am': '0 8 * * 4',
  'friday_5pm': '0 17 * * 5',
  'friday_6pm': '0 18 * * 5',
  'saturday_10am': '0 10 * * 6',
  
  // Common schedule names
  'daily_morning': '0 8 * * *',
  'daily_evening': '0 18 * * *',
  'weekday_morning': '0 8 * * 1-5',
  'weekend_morning': '0 10 * * 0,6',
  'weekly': '0 9 * * 1', // Default to Monday 9am
  'monthly': '0 9 1 * *', // 1st of month at 9am
  
  // Human-readable strings
  'every morning': '0 8 * * *',
  'every evening': '0 18 * * *',
  'every day': '0 9 * * *',
  'every week': '0 9 * * 1',
  'every month': '0 9 1 * *',
};

// Map hour values (from reminder_time prompts) to daily cron
const HOUR_TO_DAILY_CRON: Record<string, string> = {
  '6': '0 6 * * *',
  '7': '0 7 * * *',
  '8': '0 8 * * *',
  '9': '0 9 * * *',
  '10': '0 10 * * *',
  '11': '0 11 * * *',
  '12': '0 12 * * *',
  '13': '0 13 * * *',
  '14': '0 14 * * *',
  '15': '0 15 * * *',
  '16': '0 16 * * *',
  '17': '0 17 * * *',
  '18': '0 18 * * *',
  '19': '0 19 * * *',
  '20': '0 20 * * *',
  '21': '0 21 * * *',
};

/**
 * Converts HH:MM time format to daily cron expression
 */
function timeToDailyCron(time: string): string | null {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  
  const hour = parseInt(match[1]);
  const minute = parseInt(match[2]);
  
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  
  return `${minute} ${hour} * * *`;
}

// Map frequency values (every N days) to interval descriptions
// Note: Standard cron doesn't support "every N days" well, so we use workarounds
const FREQUENCY_TO_CRON: Record<string, string> = {
  '1': '0 12 * * *',              // Every day at noon
  '2': '0 12 */2 * *',            // Every 2 days at noon
  '3': '0 12 */3 * *',            // Every 3 days at noon
  '5': '0 12 */5 * *',            // Every 5 days at noon
  '7': '0 12 * * 0',              // Once a week (Sunday noon)
  '14': '0 12 1,15 * *',          // Twice a month (1st and 15th)
  '30': '0 12 1 * *',             // Once a month (1st)
};

/**
 * Converts a user-provided schedule value to a cron expression.
 * Handles various input formats:
 * - Already a cron expression (contains * or numbers with spaces)
 * - Human-readable schedule names ('sunday_9am', 'daily_morning')
 * - Hour values for daily reminders ('8' = 8 AM)
 * - Frequency values for intervals ('3' = every 3 days)
 * - Human-readable strings ('every morning')
 * - On-demand/manual only ('on_demand', 'manual', 'none')
 * 
 * @param value - The schedule value from user input
 * @param templateSchedule - The template's default schedule (as fallback context)
 * @returns A valid cron expression, 'manual' for on-demand only, or null if conversion failed
 */
export function convertScheduleToCron(
  value: string,
  templateSchedule?: string
): string | null {
  if (!value || value.trim() === '') {
    return null;
  }
  
  const normalized = value.toLowerCase().trim();
  
  // On-demand / manual only - no scheduled runs
  if (['on_demand', 'on demand', 'manual', 'manual_only', 'manual only', 'none', 'disabled'].includes(normalized)) {
    return 'manual';
  }
  
  // Already a cron expression (contains asterisks and follows pattern)
  if (isCronExpression(value)) {
    return value;
  }
  
  // Check HH:MM time format (from time picker)
  const timeResult = timeToDailyCron(value);
  if (timeResult) {
    return timeResult;
  }
  
  // Check direct mappings first
  if (SCHEDULE_MAPPINGS[normalized]) {
    return SCHEDULE_MAPPINGS[normalized];
  }
  
  // Check if it's an hour value (single or double digit number)
  if (/^\d{1,2}$/.test(normalized) && parseInt(normalized) >= 0 && parseInt(normalized) <= 23) {
    // Could be hour for daily reminder OR frequency for interval
    // Use context from template schedule to determine
    if (templateSchedule?.includes('every') && templateSchedule?.includes('day')) {
      // Template suggests interval-based, treat as frequency
      return FREQUENCY_TO_CRON[normalized] || null;
    }
    // Default to hour-based (daily at that hour)
    return HOUR_TO_DAILY_CRON[normalized] || null;
  }
  
  // Check frequency mappings for "every N days" style
  if (FREQUENCY_TO_CRON[normalized]) {
    return FREQUENCY_TO_CRON[normalized];
  }
  
  // Try to parse human-readable schedule strings
  const parsed = parseHumanSchedule(normalized);
  if (parsed) {
    return parsed;
  }
  
  // If we can't parse it, return null (will fall back to template default)
  console.warn(`[schedule-converter] Could not convert schedule value: "${value}"`);
  return null;
}

/**
 * Determines if a string looks like a cron expression.
 */
function isCronExpression(value: string): boolean {
  // Basic cron pattern: has asterisks or is 5 space-separated fields
  const cronRegex = /^[\d\*\/\-\,]+(\s+[\d\*\/\-\,]+){4}$/;
  return cronRegex.test(value.trim()) || value.includes('*');
}

/**
 * Attempts to parse human-readable schedule descriptions.
 */
function parseHumanSchedule(value: string): string | null {
  // "Daily at 7am" or "daily at 7 am"
  const dailyAtMatch = value.match(/daily\s+at\s+(\d{1,2})\s*(am|pm)?/i);
  if (dailyAtMatch) {
    let hour = parseInt(dailyAtMatch[1]);
    const isPM = dailyAtMatch[2]?.toLowerCase() === 'pm';
    if (isPM && hour < 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
    return `0 ${hour} * * *`;
  }
  
  // "Sundays at 9am" or "Every Sunday at 9am"
  const dayAtMatch = value.match(/(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\s+at\s+(\d{1,2})\s*(am|pm)?/i);
  if (dayAtMatch) {
    const dayMap: Record<string, number> = {
      sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
      thursday: 4, friday: 5, saturday: 6
    };
    const day = dayMap[dayAtMatch[1].toLowerCase()];
    let hour = parseInt(dayAtMatch[2]);
    const isPM = dayAtMatch[3]?.toLowerCase() === 'pm';
    if (isPM && hour < 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
    return `0 ${hour} * * ${day}`;
  }
  
  // "Every 3 days at random time 9am-8pm" (template default format)
  const everyNDaysMatch = value.match(/every\s+(\d+)\s+days?/i);
  if (everyNDaysMatch) {
    const days = everyNDaysMatch[1];
    return FREQUENCY_TO_CRON[days] || `0 12 */${days} * *`;
  }
  
  // "7:00 AM" or "7:00AM" or "7 AM"
  const timeMatch = value.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (timeMatch) {
    let hour = parseInt(timeMatch[1]);
    const isPM = timeMatch[3].toLowerCase() === 'pm';
    if (isPM && hour < 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
    const minute = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
    return `${minute} ${hour} * * *`;
  }
  
  return null;
}

/**
 * Gets a human-readable description of a cron expression.
 * Used for displaying schedule info in the UI.
 */
export function cronToHuman(cron: string): string {
  if (!cron || cron === 'manual') return 'On demand only';
  
  // Check reverse mappings
  for (const [human, cronExpr] of Object.entries(SCHEDULE_MAPPINGS)) {
    if (cronExpr === cron) {
      return formatScheduleName(human);
    }
  }
  
  // Parse cron expression
  const parts = cron.split(/\s+/);
  if (parts.length !== 5) return cron;
  
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;
  
  // Daily at specific hour
  if (dayOfMonth === '*' && month === '*' && dayOfWeek === '*') {
    const hourNum = parseInt(hour);
    const period = hourNum >= 12 ? 'PM' : 'AM';
    const displayHour = hourNum > 12 ? hourNum - 12 : (hourNum === 0 ? 12 : hourNum);
    return `Daily at ${displayHour}:${minute.padStart(2, '0')} ${period}`;
  }
  
  // Specific day of week
  if (dayOfMonth === '*' && month === '*' && dayOfWeek !== '*') {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayNum = parseInt(dayOfWeek);
    const hourNum = parseInt(hour);
    const period = hourNum >= 12 ? 'PM' : 'AM';
    const displayHour = hourNum > 12 ? hourNum - 12 : (hourNum === 0 ? 12 : hourNum);
    return `${days[dayNum]} at ${displayHour}:${minute.padStart(2, '0')} ${period}`;
  }
  
  return cron; // Return raw if we can't parse
}

function formatScheduleName(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/(\d+)(am|pm)/gi, (_, num, period) => `${num} ${period.toUpperCase()}`)
    .replace(/\b\w/g, c => c.toUpperCase());
}


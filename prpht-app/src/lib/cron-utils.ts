/**
 * Convert cron expression or interval to human-readable schedule description
 */
export function cronToHumanReadable(cron: string | null, intervalMinutes?: number | null): string {
  // Handle interval-based schedules
  if (intervalMinutes) {
    if (intervalMinutes === 1) return 'Every minute';
    if (intervalMinutes < 60) return `Every ${intervalMinutes} minutes`;
    if (intervalMinutes === 60) return 'Hourly';
    if (intervalMinutes === 1440) return 'Daily';
    if (intervalMinutes === 10080) return 'Weekly';
    if (intervalMinutes < 1440) {
      const hours = Math.round(intervalMinutes / 60);
      return `Every ${hours} hour${hours > 1 ? 's' : ''}`;
    }
    const days = Math.round(intervalMinutes / 1440);
    return `Every ${days} day${days > 1 ? 's' : ''}`;
  }
  
  if (!cron) return 'On demand';
  
  const parts = cron.split(' ');
  if (parts.length !== 5) return cron; // Return raw if not standard 5-part cron
  
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;
  
  // Every minute
  if (cron === '* * * * *') return 'Every minute';
  
  // Every N minutes (*/N * * * *)
  if (minute.startsWith('*/') && hour === '*' && dayOfMonth === '*' && month === '*' && dayOfWeek === '*') {
    const n = parseInt(minute.slice(2));
    if (n === 1) return 'Every minute';
    return `Every ${n} minutes`;
  }
  
  // Hourly at specific minute (N * * * *)
  if (minute !== '*' && !minute.includes('/') && hour === '*' && dayOfMonth === '*' && month === '*' && dayOfWeek === '*') {
    const m = parseInt(minute);
    if (m === 0) return 'Hourly';
    return `Hourly at :${m.toString().padStart(2, '0')}`;
  }
  
  // Every N hours (0 */N * * *)
  if (hour.startsWith('*/') && dayOfMonth === '*' && month === '*' && dayOfWeek === '*') {
    const n = parseInt(hour.slice(2));
    if (n === 1) return 'Hourly';
    return `Every ${n} hours`;
  }
  
  // Daily at specific time (M H * * *)
  if (minute !== '*' && hour !== '*' && !hour.includes('/') && dayOfMonth === '*' && month === '*' && dayOfWeek === '*') {
    const h = parseInt(hour);
    const m = parseInt(minute);
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    if (m === 0) {
      return `Daily at ${hour12}${period}`;
    }
    return `Daily at ${hour12}:${m.toString().padStart(2, '0')}${period}`;
  }
  
  // Weekly (specific day of week)
  if (dayOfWeek !== '*' && !dayOfWeek.includes('/') && dayOfMonth === '*' && month === '*') {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayNum = parseInt(dayOfWeek);
    if (!isNaN(dayNum) && dayNum >= 0 && dayNum <= 6) {
      if (minute !== '*' && hour !== '*') {
        const h = parseInt(hour);
        const period = h >= 12 ? 'PM' : 'AM';
        const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
        return `${days[dayNum]}s at ${hour12}${period}`;
      }
      return `Weekly on ${days[dayNum]}`;
    }
  }
  
  // Monthly (specific day of month)
  if (dayOfMonth !== '*' && !dayOfMonth.includes('/') && month === '*' && dayOfWeek === '*') {
    const day = parseInt(dayOfMonth);
    const suffix = day === 1 ? 'st' : day === 2 ? 'nd' : day === 3 ? 'rd' : 'th';
    if (minute !== '*' && hour !== '*') {
      const h = parseInt(hour);
      const period = h >= 12 ? 'PM' : 'AM';
      const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      return `Monthly on the ${day}${suffix} at ${hour12}${period}`;
    }
    return `Monthly on the ${day}${suffix}`;
  }
  
  // Fallback - return a simplified description
  return 'Scheduled';
}

/**
 * Format a schedule for display, handling both cron and interval
 */
export function formatSchedule(trigger: { cronExpression?: string | null; intervalMinutes?: number | null }): string {
  return cronToHumanReadable(trigger.cronExpression ?? null, trigger.intervalMinutes);
}


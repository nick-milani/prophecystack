/**
 * Simple in-memory log buffer for server logs
 * Stores recent logs for admin viewing
 */

export interface LogEntry {
  timestamp: Date;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  data?: any;
}

class LogBuffer {
  private logs: LogEntry[] = [];
  private maxSize = 1000; // Keep last 1000 log entries

  add(level: LogEntry['level'], message: string, data?: any) {
    const entry: LogEntry = {
      timestamp: new Date(),
      level,
      message,
      data,
    };

    this.logs.push(entry);

    // Keep only the most recent logs
    if (this.logs.length > this.maxSize) {
      this.logs = this.logs.slice(-this.maxSize);
    }
  }

  getLogs(limit: number = 100, level?: LogEntry['level']): LogEntry[] {
    let filtered = this.logs;

    if (level) {
      filtered = filtered.filter((log) => log.level === level);
    }

    return filtered.slice(-limit);
  }

  clear() {
    this.logs = [];
  }

  getStats() {
    const total = this.logs.length;
    const byLevel = {
      info: this.logs.filter((l) => l.level === 'info').length,
      warn: this.logs.filter((l) => l.level === 'warn').length,
      error: this.logs.filter((l) => l.level === 'error').length,
      debug: this.logs.filter((l) => l.level === 'debug').length,
    };

    return { total, byLevel };
  }
}

export const logBuffer = new LogBuffer();

// Override console methods to capture logs
if (typeof window === 'undefined') {
  // Server-side only
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  const originalDebug = console.debug;

  console.log = (...args: any[]) => {
    logBuffer.add('info', args.join(' '), args.length > 1 ? args : undefined);
    originalLog(...args);
  };

  console.warn = (...args: any[]) => {
    logBuffer.add('warn', args.join(' '), args.length > 1 ? args : undefined);
    originalWarn(...args);
  };

  console.error = (...args: any[]) => {
    logBuffer.add('error', args.join(' '), args.length > 1 ? args : undefined);
    originalError(...args);
  };

  console.debug = (...args: any[]) => {
    logBuffer.add('debug', args.join(' '), args.length > 1 ? args : undefined);
    originalDebug(...args);
  };
}


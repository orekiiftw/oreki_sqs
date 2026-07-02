import { EventEmitter } from 'events';

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  service: string;
  message: string;
  details?: any;
}

class LogEmitter extends EventEmitter {
  private static instance: LogEmitter;
  private logHistory: LogEntry[] = [];
  private maxHistorySize = 100;

  private constructor() {
    super();
  }

  public static getInstance(): LogEmitter {
    if (!LogEmitter.instance) {
      LogEmitter.instance = new LogEmitter();
    }
    return LogEmitter.instance;
  }

  public log(level: 'info' | 'warn' | 'error', service: string, message: string, details?: any): void {
    const logEntry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service,
      message,
      details,
    };

    // Format console output
    const consoleMsg = `[${logEntry.timestamp}] [${level.toUpperCase()}] [${service}] ${message}`;
    if (level === 'error') {
      console.error(consoleMsg, details || '');
    } else if (level === 'warn') {
      console.warn(consoleMsg, details || '');
    } else {
      console.log(consoleMsg, details || '');
    }

    // Keep history
    this.logHistory.push(logEntry);
    if (this.logHistory.length > this.maxHistorySize) {
      this.logHistory.shift();
    }

    // Emit event for SSE streams
    this.emit('log', logEntry);
  }

  public getHistory(): LogEntry[] {
    return this.logHistory;
  }

  public clearHistory(): void {
    this.logHistory = [];
  }
}

export const logger = LogEmitter.getInstance();

import { redactSecrets } from '../utils/redaction.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  correlationId?: string;
  context?: Record<string, unknown>;
}

function writeLog(level: LogLevel, message: string, context?: Record<string, unknown>, correlationId?: string) {
  const sanitizedContext = context ? (redactSecrets(context) as Record<string, unknown>) : undefined;
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(correlationId ? { correlationId } : {}),
    ...(sanitizedContext && Object.keys(sanitizedContext).length > 0 ? { context: sanitizedContext } : {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>, correlationId?: string) =>
    writeLog('debug', message, context, correlationId),
  info: (message: string, context?: Record<string, unknown>, correlationId?: string) =>
    writeLog('info', message, context, correlationId),
  warn: (message: string, context?: Record<string, unknown>, correlationId?: string) =>
    writeLog('warn', message, context, correlationId),
  error: (message: string, context?: Record<string, unknown>, correlationId?: string) =>
    writeLog('error', message, context, correlationId),
};

export interface ServerErrorLog {
  id: string;
  timestamp: string;
  category: 'chat' | 'image_gen' | 'image_edit' | 'auth' | 'provider_test' | 'tts' | 'system' | 'agent_gen' | 'agent_chat';
  provider?: string;
  statusCode?: number;
  message: string;
}

export interface UsageMetrics {
  chatRequests: number;
  chatErrors: number;
  imageGenerations: number;
  imageEdits: number;
  imageErrors: number;
  authChecks: number;
  lastActivityAt: string | null;
  startedAt: string;
}

const MAX_LOGS = 80;
const errorLogs: ServerErrorLog[] = [];

export const metrics: UsageMetrics = {
  chatRequests: 0,
  chatErrors: 0,
  imageGenerations: 0,
  imageEdits: 0,
  imageErrors: 0,
  authChecks: 0,
  lastActivityAt: null,
  startedAt: new Date().toISOString(),
};

function sanitizeLogMessage(raw: string): string {
  // Never store potential API keys, bearer tokens, or long raw payloads in logs
  return raw
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z\-_\.]+/gi, 'Bearer [REDACTED]')
    .slice(0, 320);
}

export function recordServerError(
  category: ServerErrorLog['category'],
  message: string,
  options?: { provider?: string; statusCode?: number }
): void {
  const entry: ServerErrorLog = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    category,
    provider: options?.provider,
    statusCode: options?.statusCode,
    message: sanitizeLogMessage(message),
  };
  errorLogs.unshift(entry);
  if (errorLogs.length > MAX_LOGS) {
    errorLogs.length = MAX_LOGS;
  }
}

export function getRecentErrorLogs(): ServerErrorLog[] {
  return [...errorLogs];
}

export function markActivity(): void {
  metrics.lastActivityAt = new Date().toISOString();
}

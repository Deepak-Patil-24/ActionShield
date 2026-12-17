const SENSITIVE_KEY_PATTERNS = [
  /pass(word)?/i,
  /secret/i,
  /token/i,
  /api[-_]?key/i,
  /authorization/i,
  /cookie/i,
  /credential/i,
  /private[-_]?key/i,
  /encryption[-_]?key/i,
  /database[-_]?url/i,
  /connection[-_]?string/i,
];

const SECRET_VALUE_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]'],
  [/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [REDACTED]'],
  [/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_GOOGLE_KEY]'],
  [/hs_[0-9A-Za-z\-_]{12,}/g, '[REDACTED_HINDSIGHT_KEY]'],
  [/ghp_[0-9A-Za-z]{20,}/g, '[REDACTED_GITHUB_TOKEN]'],
  [/github_pat_[0-9A-Za-z_]{20,}/g, '[REDACTED_GITHUB_TOKEN]'],
  [/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_API_KEY]'],
  [/postgres(ql)?:\/\/[^:\s]+:[^@\s]+@[^\s]+/gi, 'postgresql://[REDACTED]'],
  [/rediss?:\/\/[^:\s]*:[^@\s]+@[^\s]+/gi, 'redis://[REDACTED]'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]'],
];

export function redactText(input: string): string {
  let output = input;
  for (const [pattern, replacement] of SECRET_VALUE_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

export function sanitizeExternalText(input: string, maxLength = 8000): string {
  const truncated = input.length > maxLength ? `${input.slice(0, maxLength)}...[TRUNCATED]` : input;
  // Strip null bytes and non-printable control chars (except tab/newline/CR)
  const cleaned = truncated.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return redactText(cleaned);
}

export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, depth + 1));
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactText(value.message),
    };
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERNS.some((p) => p.test(key))) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSecrets(val, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

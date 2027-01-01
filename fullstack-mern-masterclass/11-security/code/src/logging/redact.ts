const SENSITIVE = /pass(word|code)?|secret|token|authorization|cookie|otp|cvv|card|api[-_]?key|pan$|aadhaar/i;

/** Makes a copy for the log without secrets, without endless nesting, and without line breaks that could fake entries. */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return value.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]').replace(/[\r\n\u2028\u2029]+/g, ' ').slice(0, 1_000);
  }
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= 5) return '[too deep]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (value instanceof Error) return { name: value.name, message: redact(value.message) };
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, SENSITIVE.test(key) ? '[hidden]' : redact(v, depth + 1)]));
}

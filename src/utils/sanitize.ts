export function sanitizeString(value: string): string {
  return value.replace(/[<>]/g, '').trim();
}

export function sanitizeBodyStrings<T>(obj: T): T {
  if (typeof obj === 'string') {
    return sanitizeString(obj) as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeBodyStrings(item)) as unknown as T;
  }
  if (obj && typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = sanitizeBodyStrings(v);
    }
    return out as T;
  }
  return obj;
}

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options: { timeoutMs?: number; retries?: number; headers?: Record<string, string> } = {}
): Promise<T> {
  const { timeoutMs = 12000, retries = 2, headers = {} } = options;

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': DEFAULT_UA,
          Accept: 'application/json',
          'Accept-Language': 'es-AR,es;q=0.9',
          ...headers,
        },
        signal: controller.signal,
      });

      if (!res.ok && res.status !== 206) {
        throw new Error(`HTTP ${res.status} en ${url}`);
      }

      return (await res.json()) as T;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) {
        await sleep(350 * (attempt + 1) + Math.floor(Math.random() * 250));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new Error(`Fallo al consultar ${url}`);
}

/**
 * Alternativa compatível com versões antigas do Android WebView / Samsung Internet
 * onde `AbortSignal.timeout()` pode não existir.
 */
export async function fetchComTimeout(
  url: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 10000,
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller && !init.signal ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * Gera identificadores únicos mesmo em contextos WebView onde `crypto.randomUUID()` não exista.
 */
export function gerarIdSeguro(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

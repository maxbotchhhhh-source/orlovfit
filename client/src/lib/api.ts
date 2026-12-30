let csrf = '';
export const setCsrf = (t: string) => { csrf = t; };
export const getCsrf = () => csrf;

export interface ApiError extends Error { status: number; field?: string | null }

/** JSON-запрос к API; для изменяющих методов добавляет CSRF-токен. */
export async function api<T = any>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  let r: Response;
  try {
    r = await fetch(url, { method, headers, credentials: 'same-origin', body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    const e = new Error('Ошибка сети. Проверьте соединение и повторите.') as ApiError;
    e.status = 0;
    throw e;
  }
  let data: any = null;
  try { data = await r.json(); } catch { /* не JSON */ }
  if (!r.ok || (data && data.ok === false)) {
    const e = new Error((data && data.error) || 'Запрос не выполнен.') as ApiError;
    e.status = r.status;
    e.field = data?.field ?? null;
    throw e;
  }
  return data as T;
}

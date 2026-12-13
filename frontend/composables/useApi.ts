import { ofetch, type FetchOptions } from 'ofetch';
import type { AuthUser } from '~/types/auth';

interface ApiErrorBody {
  message?: string | string[];
  statusCode?: number;
}

function createIdempotencyKey(): string {
  const key = globalThis.crypto?.randomUUID?.();
  if (!key) {
    throw new Error('Secure UUID generation is not available in this runtime');
  }
  return key;
}

function isFinancialMutation(path: string, method: string): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return false;
  return /^\/accounts\/\d+\/cash-(in|out)$/.test(path)
    || path === '/transactions'
    || /^\/contributiondues\/\d+\/pay$/.test(path)
    || /^\/savingsvaults\/\d+\/(deposit|withdraw)$/.test(path)
    || /^\/savingsvaults\/\d+\/accrue-interest$/.test(path)
    || path === '/withdrawalrequests'
    || path === '/withdrawalapprovals';
}

export function useApi() {
  const config = useRuntimeConfig();
  const token = useCookie<string | null>('nexusbank_token');
  const user = useCookie<AuthUser | null>('nexusbank_user');

  return async function apiRequest<T>(
    path: string,
    options: FetchOptions<'json'> = {},
  ): Promise<T> {
    const method = String(options.method ?? 'GET').toUpperCase();
    const headers = new Headers(options.headers);

    if (token.value) headers.set('Authorization', `Bearer ${token.value}`);
    if (isFinancialMutation(path, method) && !headers.has('Idempotency-Key')) {
      headers.set('Idempotency-Key', createIdempotencyKey());
    }

    return await ofetch<T>(path, {
      ...options,
      baseURL: config.public.apiBaseUrl,
      headers,
      onResponseError: ({ response }) => {
        const status = response.status;
        const body = response._data as ApiErrorBody | undefined;
        const message = Array.isArray(body?.message)
          ? body.message.join(', ')
          : typeof body?.message === 'string'
            ? body.message
            : undefined;

        if (status === 401) {
          token.value = null;
          user.value = null;
          useAuthStore().clearSession();
          if (import.meta.client) void navigateTo('/login');
        }

        const fallbackMessages: Record<number, string> = {
          401: 'Your session has expired. Please sign in again.',
          403: 'Access denied. This action may require a role or paid contribution dues.',
          422: 'The payment provider rejected the submitted details. Check them and try again.',
          429: 'A request limit or withdrawal cooldown is active. Check the latest request time before retrying.',
        };
        throw createError({
          statusCode: status,
          statusMessage: message ?? fallbackMessages[status] ?? 'The API request failed.',
          message: message ?? fallbackMessages[status] ?? 'The API request failed.',
        });
      },
    });
  };
}

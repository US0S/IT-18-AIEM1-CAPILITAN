import type { AuthUser, LoginResponse, RegisterInput } from '~/types/auth';

export const useAuthStore = defineStore('auth', () => {
  const config = useRuntimeConfig();
  const tokenCookie = useCookie<string | null>('nexusbank_token', {
    default: () => null,
    sameSite: 'lax',
    secure: config.public.appEnv === 'production',
    maxAge: 60 * 15,
  });
  const userCookie = useCookie<AuthUser | null>('nexusbank_user', {
    default: () => null,
    sameSite: 'lax',
    secure: config.public.appEnv === 'production',
    maxAge: 60 * 15,
  });
  const token = tokenCookie;
  const user = userCookie;
  const isAuthenticated = computed(() => Boolean(token.value));
  const api = useApi();

  async function login(input: { email: string; password: string }) {
    const result = await api<LoginResponse>('/auth/login', {
      method: 'POST',
      body: input,
    });
    token.value = result.accessToken;
    user.value = result.user;
  }

  async function register(input: RegisterInput) {
    return await api<{ user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: input,
    });
  }

  async function logout() {
    const activeToken = token.value;
    clearSession();
    if (!activeToken) return;
    let logoutError: unknown;
    try {
      await api<{ message: string }>('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
    } catch (error) {
      logoutError = error;
    }
    if (logoutError) throw logoutError;
  }

  function clearSession() {
    token.value = null;
    user.value = null;
  }

  return { token, user, isAuthenticated, login, register, logout, clearSession };
});

import type {
  AuthUser,
  LoginResponse,
  LoginResult,
  RegisterInput,
} from '~/types/auth';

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
    const result = await api<LoginResult>('/auth/login', {
      method: 'POST',
      body: input,
    });
    if (!('requiresReactivation' in result)) {
      token.value = result.accessToken;
      user.value = result.user;
    }
    return result;
  }

  async function requestLoginOtp(input: { email: string; password: string }) {
    return await api<{
      sent: boolean;
      message: string;
      expiresInSeconds: number;
      devOtp?: string;
    }>('/auth/login/otp', {
      method: 'POST',
      body: input,
    });
  }

  async function verifyLoginOtp(input: { email: string; password: string; otp: string }) {
    const result = await api<LoginResponse>('/auth/login/verify', {
      method: 'POST',
      body: input,
    });
    token.value = result.accessToken;
    user.value = result.user;
    return result;
  }

  async function reactivate(input: { email: string; password: string }) {
    const result = await api<LoginResponse>('/auth/reactivate-self', {
      method: 'POST',
      body: input,
    });
    token.value = result.accessToken;
    user.value = result.user;
    return result;
  }

  async function deactivateSelf(currentPassword: string) {
    return await api<{ message: string }>('/auth/deactivate-self', {
      method: 'POST',
      body: { currentPassword },
    });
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

  return {
    token,
    user,
    isAuthenticated,
    login,
    requestLoginOtp,
    verifyLoginOtp,
    reactivate,
    deactivateSelf,
    register,
    logout,
    clearSession,
  };
});

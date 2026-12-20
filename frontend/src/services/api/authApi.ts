import { apiClient, refreshAccessToken } from './client';
import { useAuthStore } from '../../store/useAuthStore';
import type { RoleName } from '../../types';

export interface AuthenticatedUser {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  role: RoleName;
  roles: RoleName[];
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  user: AuthenticatedUser;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  full_name: string;
  email: string;
  password: string;
}

export async function login(input: LoginInput): Promise<AuthenticatedUser> {
  const { data } = await apiClient.post<AuthTokenResponse>('/auth/login', input);
  useAuthStore.getState().setSession(data.user, data.access_token);
  return data.user;
}

/** Public registration always creates a Student; no role is accepted from the browser. */
export async function register(input: RegisterInput): Promise<AuthenticatedUser> {
  const { data } = await apiClient.post<AuthTokenResponse>('/auth/register', input);
  useAuthStore.getState().setSession(data.user, data.access_token);
  return data.user;
}

export async function getCurrentUser(): Promise<AuthenticatedUser> {
  const { data } = await apiClient.get<{ user: AuthenticatedUser }>('/auth/me');
  return data.user;
}

/** Restores the refresh-cookie session, then reloads the server's current role assignment. */
let bootstrapPromise: Promise<void> | null = null;

export function bootstrapAuthSession(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      try {
        await refreshAccessToken();
        const user = await getCurrentUser();
        useAuthStore.getState().updateUser(user);
      } catch {
        useAuthStore.getState().clearSession();
      }
    })();
  }

  return bootstrapPromise;
}

export async function logout(): Promise<void> {
  try {
    await apiClient.post('/auth/logout', {});
  } finally {
    useAuthStore.getState().clearSession();
  }
}

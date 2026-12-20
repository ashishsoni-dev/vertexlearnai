import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { getMemoryAccessToken } from './accessToken';
import { useAuthStore } from '../../store/useAuthStore';
import type { AuthTokenResponse } from './authApi';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || '/api/v1';

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
  requestId?: string;
}

type RetriableAxiosRequestConfig = InternalAxiosRequestConfig & {
  authRetryAttempted?: boolean;
};

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 10_000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// This isolated client sends only the HttpOnly refresh cookie. It never receives
// the access token and does not run through the normal 401 retry interceptor.
const refreshClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 10_000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

let refreshInFlight: Promise<string> | null = null;

export async function refreshAccessToken(): Promise<string> {
  if (!refreshInFlight) {
    refreshInFlight = refreshClient
      .post<AuthTokenResponse>('/auth/refresh', {})
      .then(({ data }) => {
        useAuthStore.getState().setSession(data.user, data.access_token);
        return data.access_token;
      })
      .catch((error: unknown) => {
        useAuthStore.getState().clearSession();
        throw error;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }

  return refreshInFlight;
}

function isCredentialFlowEndpoint(url: string | undefined): boolean {
  return /^\/?auth\/(login|register|refresh|logout)(?:\?|$)/.test(url ?? '');
}

function isAuthEndpoint(url: string | undefined): boolean {
  return /^\/?auth\/(login|register|refresh|logout|me)(?:\?|$)/.test(url ?? '');
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getMemoryAccessToken();
  if (token && !isCredentialFlowEndpoint(config.url)) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const request = error.config as RetriableAxiosRequestConfig | undefined;
    const isUnauthorized = error.response?.status === 401;

    if (!request || !isUnauthorized || isAuthEndpoint(request.url)) {
      return Promise.reject(error);
    }

    if (request.authRetryAttempted) {
      useAuthStore.getState().clearSession();
      return Promise.reject(error);
    }

    request.authRetryAttempted = true;

    try {
      const freshToken = await refreshAccessToken();
      request.headers.set('Authorization', `Bearer ${freshToken}`);
      return await apiClient(request);
    } catch {
      useAuthStore.getState().clearSession();
      return Promise.reject(error);
    }
  },
);

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError<ApiErrorBody>(error)) return fallback;

  const status = error.response?.status;
  if (status === 401) return 'Your email or password is incorrect, or your session has expired.';
  if (status === 403) return 'You do not have permission to perform this action.';
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (status === 503) return 'The learning service is temporarily unavailable. Please try again later.';

  const serverMessage = error.response?.data?.error?.message;
  if (serverMessage) return serverMessage;
  if (error.code === 'ERR_NETWORK') return 'Unable to reach the LMS API. Check that the backend is running.';
  if (error.code === 'ECONNABORTED') return 'The request timed out. Please try again.';

  return fallback;
}

import { create } from 'zustand';
import { queryClient } from '../app/queryClient';
import { clearMemoryAccessToken, setMemoryAccessToken } from '../services/api/accessToken';
import type { AuthenticatedUser } from '../services/api/authApi';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  user: AuthenticatedUser | null;
  status: AuthStatus;
  setSession: (user: AuthenticatedUser, accessToken: string) => void;
  updateUser: (user: AuthenticatedUser) => void;
  setStatus: (status: AuthStatus) => void;
  clearSession: () => void;
}

/** Auth state is deliberately not persisted; only the theme preference is persisted. */
export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  status: 'loading',
  setSession: (user, accessToken) => {
    setMemoryAccessToken(accessToken);
    set({ user, status: 'authenticated' });
  },
  updateUser: (user) => set({ user, status: 'authenticated' }),
  setStatus: (status) => set({ status }),
  clearSession: () => {
    const hadAuthenticatedSession = get().user !== null;

    clearMemoryAccessToken();

    if (hadAuthenticatedSession) {
      queryClient.clear();
    }
    set({ user: null, status: 'unauthenticated' });
  },
}));

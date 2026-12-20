import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ThemeMode } from '../types';

interface UIState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: 'dark',
      setTheme: (theme) => set({ theme }),
      toggleTheme: () =>
        set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' })),
    }),
    {
      name: 'vertexlearn-ui-preferences',
      storage: createJSONStorage(() => localStorage),
      merge: (persistedState, currentState) => {
        const saved = persistedState as Partial<UIState> | undefined;
        return { ...currentState, theme: saved?.theme === 'light' ? 'light' : 'dark' };
      },
      partialize: (state) => ({ theme: state.theme }) as UIState,
    },
  ),
);

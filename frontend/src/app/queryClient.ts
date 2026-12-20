import { QueryClient } from '@tanstack/react-query';

/** One application-wide query cache so authentication changes can clear user data. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 0,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});

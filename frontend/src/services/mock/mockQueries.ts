import { queryOptions } from '@tanstack/react-query';
import { mockApi } from './mockApi.ts';

/**
 * Single query-key registry for Phase 1 mock reads.
 * Keep entity detail reads under the same course prefix so approval changes
 * can invalidate the entire course cache in one operation.
 */
export const mockQueryKeys = {
  courses: {
    all: ['mock', 'courses'] as const,
    catalog: () => ['mock', 'courses', 'catalog'] as const,
    detail: (courseId: string) => ['mock', 'courses', 'detail', courseId] as const,
  },
};

/** Typed TanStack Query options shared by every screen that reads courses. */
export const mockQueries = {
  courses: {
    catalog: () => queryOptions({
      queryKey: mockQueryKeys.courses.catalog(),
      queryFn: () => mockApi.listCourses(),
    }),
    detail: (courseId: string) => queryOptions({
      queryKey: mockQueryKeys.courses.detail(courseId),
      queryFn: () => mockApi.getCourse(courseId),
    }),
  },
};

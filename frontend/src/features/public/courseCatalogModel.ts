import type { CourseCatalogParams, CourseDifficulty, PublicCourseListItem } from '../../services/api/coursesApi';

export type DifficultyFilter = 'All Levels' | 'Beginner' | 'Intermediate' | 'Advanced';
export type RatingFilter = 'All Ratings' | '4.5+ stars' | '4.0+ stars' | '3.0+ stars' | 'Unrated';
export type SortFilter = 'Newest' | 'Title A–Z' | 'Title Z–A';

const difficultyValues: Record<Exclude<DifficultyFilter, 'All Levels'>, CourseDifficulty> = {
  Beginner: 'beginner',
  Intermediate: 'intermediate',
  Advanced: 'advanced',
};

export function buildCourseCatalogParams(input: {
  search: string;
  category: string;
  difficulty: DifficultyFilter;
  rating: RatingFilter;
  sort: SortFilter;
  page: number;
  limit?: number;
}): CourseCatalogParams {
  const params: CourseCatalogParams = {
    page: input.page,
    limit: input.limit ?? 12,
    sort: input.sort === 'Title A–Z' ? 'title_asc' : input.sort === 'Title Z–A' ? 'title_desc' : 'newest',
  };

  const search = input.search.trim();
  if (search) params.q = search.slice(0, 120);
  if (input.category && input.category !== 'All Courses') params.category = input.category;
  if (input.difficulty !== 'All Levels') params.difficulty = difficultyValues[input.difficulty];

  if (input.rating === 'Unrated') params.unrated = true;
  if (input.rating === '4.5+ stars') params.min_rating = 4.5;
  if (input.rating === '4.0+ stars') params.min_rating = 4;
  if (input.rating === '3.0+ stars') params.min_rating = 3;

  return params;
}

export function getCourseCategories(courses: PublicCourseListItem[]): string[] {
  return Array.from(new Set(courses
    .map((course) => course.category?.trim())
    .filter((category): category is string => Boolean(category))))
    .sort((a, b) => a.localeCompare(b));
}

export function formatCourseDifficulty(value: CourseDifficulty | null): string {
  if (!value) return 'Not specified';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatCourseRating(rating: number | null, ratingCount: number): string {
  if (rating === null || ratingCount <= 0) return 'Not rated yet';
  return `${rating.toFixed(1)} · ${ratingCount} rating${ratingCount === 1 ? '' : 's'}`;
}

export function formatLectureDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'Duration not specified';
  if (seconds < 60) return `${Math.floor(seconds)} sec`;
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

export function getCourseLessonCount(modules: Array<{ lectures: unknown[] }>): number {
  return modules.reduce((total, module) => total + module.lectures.length, 0);
}

export function getCourseVideoCount(modules: Array<{ lectures: Array<{ has_video: boolean }> }>): number {
  return modules.reduce((total, module) => total + module.lectures.filter((lecture) => lecture.has_video).length, 0);
}

export function getCourseResourceCount(modules: Array<{ lectures: Array<{ resource_count: number }> }>): number {
  return modules.reduce((total, module) => total + module.lectures.reduce((count, lecture) => count + lecture.resource_count, 0), 0);
}

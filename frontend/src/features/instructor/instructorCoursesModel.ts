import type { ManagedCourseRecord } from '../../services/api/instructorCoursesApi';

export type ManagedCourseFilter = 'All' | 'Approved' | 'Pending' | 'Rejected' | 'Archived';
export type CourseArtworkTone = 'violet' | 'cyan' | 'green' | 'amber';

export function managedCourseStatusLabel(status: ManagedCourseRecord['status']): string {
  switch (status) {
    case 'approved': return 'Approved';
    case 'pending': return 'Pending review';
    case 'rejected': return 'Changes requested';
    case 'archived': return 'Archived';
  }
}

export function managedCourseFilterCount(
  courses: readonly ManagedCourseRecord[],
  filter: ManagedCourseFilter,
): number {
  if (filter === 'All') return courses.length;
  const status = filter.toLowerCase() as ManagedCourseRecord['status'];
  return courses.filter((course) => course.status === status).length;
}

export function filterManagedCourses(
  courses: readonly ManagedCourseRecord[],
  filter: ManagedCourseFilter,
): ManagedCourseRecord[] {
  if (filter === 'All') return [...courses];
  const status = filter.toLowerCase() as ManagedCourseRecord['status'];
  return courses.filter((course) => course.status === status);
}

export function getCourseArtworkTone(category: string | null): CourseArtworkTone {
  const value = (category ?? '').toLowerCase();
  if (value.includes('data') || value.includes('artificial') || value.includes('analytics')) return 'green';
  if (value.includes('design') || value.includes('business')) return 'amber';
  if (value.includes('frontend') || value.includes('backend') || value.includes('web')) return 'cyan';
  return 'violet';
}

export function formatManagedCourseUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Update date unavailable';
  return `Updated ${new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)}`;
}

export function managedCoursePricingLabel(price: number): string {
  return price <= 0 ? 'Free course' : 'Paid price metadata · checkout disabled';
}

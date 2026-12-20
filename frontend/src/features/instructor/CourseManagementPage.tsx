import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle2, Clock3, Code2, GraduationCap, Layers3, Pencil, Plus, Search, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { getApiErrorMessage } from '../../services/api/client';
import { getManagedInstructorCourses, instructorCoursesQueryKeys } from '../../services/api/instructorCoursesApi';
import {
  filterManagedCourses,
  formatManagedCourseUpdatedAt,
  getCourseArtworkTone,
  managedCourseFilterCount,
  managedCoursePricingLabel,
  managedCourseStatusLabel,
  type ManagedCourseFilter,
} from './instructorCoursesModel';

function CourseListArtwork({ category }: { category: string | null }) {
  const tone = getCourseArtworkTone(category);
  const Icon = tone === 'cyan' ? Layers3 : tone === 'green' ? Code2 : tone === 'amber' ? GraduationCap : BookOpen;
  return (
    <div className={`course-list-art course-list-art--${tone}`} aria-hidden="true">
      <span className="course-list-art-glow" />
      <Icon size={33} strokeWidth={1.8} />
      <i /><i /><i />
    </div>
  );
}

export function InstructorCoursesPage() {
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ManagedCourseFilter>('All');
  const [page, setPage] = useState(1);
  const pageLimit = 50;
  const queryText = query.trim();
  const queryParams = { q: queryText || undefined, page, limit: pageLimit, sort: 'newest' as const };
  const coursesQuery = useQuery({
    queryKey: instructorCoursesQueryKeys.list(userId, queryParams),
    queryFn: () => getManagedInstructorCourses(queryParams),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });
  const courses = coursesQuery.data?.courses ?? [];
  const visibleCourses = filterManagedCourses(courses, filter);
  const pagination = coursesQuery.data?.pagination;

  useEffect(() => {
    setPage(1);
  }, [queryText, filter]);

  return (
    <div className="screen-page course-management-page">
      <section className="course-management-hero">
        <div className="course-management-hero-copy">
          <p className="course-management-eyebrow"><span /> INSTRUCTOR WORKSPACE</p>
          <h1>Course Management <span>&amp; Builder</span></h1>
          <p>View and manage your real course records, curriculum and review status.</p>
          <div className="course-management-hero-meta"><span><GraduationCap size={15} /> Instructor tools</span><i /> <span><CheckCircle2 size={14} /> Connected to the LMS</span></div>
        </div>
        <div className="course-management-hero-art" aria-hidden="true">
          <div className="course-builder-art-orbit course-builder-art-orbit--one" />
          <div className="course-builder-art-orbit course-builder-art-orbit--two" />
          <div className="course-builder-art-stack"><i /><i /><i /><span><BookOpen size={24} /></span></div>
          <div className="course-builder-art-screen"><div /><div /><div /></div>
          <span className="course-builder-art-spark"><Sparkles size={17} /></span>
        </div>
        <span className="course-management-demo-label">LIVE LMS RECORDS · NO FILE UPLOADS</span>
      </section>

      <div className="course-management-overview" aria-label="Course portfolio overview">
        <article><span className="course-overview-icon course-overview-icon--violet"><Layers3 size={19} /></span><div><strong>{pagination?.total ?? (coursesQuery.isPending ? '—' : courses.length)}</strong><span>Total courses</span></div></article>
        <article><span className="course-overview-icon course-overview-icon--green"><CheckCircle2 size={19} /></span><div><strong>{coursesQuery.isPending ? '—' : managedCourseFilterCount(courses, 'Approved')}</strong><span>Approved on this page</span></div></article>
        <article><span className="course-overview-icon course-overview-icon--amber"><Clock3 size={18} /></span><div><strong>{coursesQuery.isPending ? '—' : managedCourseFilterCount(courses, 'Pending')}</strong><span>Pending on this page</span></div></article>
        <article><span className="course-overview-icon course-overview-icon--cyan"><Pencil size={19} /></span><div><strong>{coursesQuery.isPending ? '—' : managedCourseFilterCount(courses, 'Rejected')}</strong><span>Changes requested</span></div></article>
      </div>

      <section className="course-list-panel">
        <div className="course-list-heading">
          <div><p className="course-panel-eyebrow">YOUR COURSE PORTFOLIO</p><h2>My courses <span>({pagination?.total ?? courses.length})</span></h2><p>Search your course records and review their current status.</p></div>
          <Link to="/instructor/courses/new" className="course-management-create-link"><Plus size={15} /> Create course</Link>
        </div>

        <div className="course-list-toolbar">
          <label className="course-list-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your courses" aria-label="Search courses" /><kbd>⌘ K</kbd></label>
          <div className="course-filter-group" role="group" aria-label="Filter courses">
            {(['All', 'Approved', 'Pending', 'Rejected', 'Archived'] as const).map((option) => (
              <button type="button" key={option} className={filter === option ? 'active' : ''} onClick={() => setFilter(option)}>{option === 'Pending' ? 'Pending review' : option === 'Rejected' ? 'Changes requested' : option}<span>{coursesQuery.isPending ? '—' : managedCourseFilterCount(courses, option)}</span></button>
            ))}
          </div>
        </div>

        {coursesQuery.isPending ? (
          <div className="course-list-empty" role="status"><span><Clock3 size={22} /></span><h3>Loading your courses</h3><p>Retrieving course records from the LMS.</p></div>
        ) : coursesQuery.isError ? (
          <div className="course-list-empty" role="alert"><span><BookOpen size={22} /></span><h3>Unable to load your courses</h3><p>{getApiErrorMessage(coursesQuery.error, 'The course list could not be loaded.')}</p><button type="button" onClick={() => void coursesQuery.refetch()}>Try again</button></div>
        ) : visibleCourses.length ? (
          <>
            <div className="course-list-grid">
              {visibleCourses.map((course) => (
                <article className="course-management-card" key={course.id}>
                  <CourseListArtwork category={course.category} />
                  <div className="course-management-card-body">
                    <div className="course-management-card-topline"><span className={`course-status-pill course-status-pill--${course.status === 'approved' ? 'published' : 'draft'}`}>{managedCourseStatusLabel(course.status)}</span><span>{course.difficulty ? course.difficulty[0].toUpperCase() + course.difficulty.slice(1) : 'Difficulty not set'}</span></div>
                    <h3>{course.title}</h3>
                    <p>{course.description || 'No course description has been added.'}</p>
                    <div className="course-management-card-meta"><span>{course.category || 'Category not selected'}</span><i /> <span>{managedCoursePricingLabel(course.price)}</span></div>
                    {course.review_comment ? <p className="course-builder-review-feedback"><strong>Administrator feedback</strong>{course.review_comment}</p> : null}
                    <div className="course-management-card-footer"><span>{formatManagedCourseUpdatedAt(course.updated_at)}</span><Link to={`/instructor/courses/${encodeURIComponent(course.id)}/edit`} className="course-management-edit-link">Manage course</Link><span className="course-management-record-id">Course record · {course.id.slice(0, 8)}</span></div>
                  </div>
                </article>
              ))}
            </div>
            {pagination && pagination.total_pages > 1 ? (
              <div className="course-list-pagination">
                <span>Page {pagination.page} of {pagination.total_pages} · {pagination.total} courses</span>
                <div>
                  <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
                  <button type="button" disabled={page >= pagination.total_pages} onClick={() => setPage((current) => Math.min(pagination.total_pages, current + 1))}>Next</button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="course-list-empty"><span><Search size={22} /></span><h3>{courses.length ? 'No courses match this status' : 'No courses yet'}</h3><p>{courses.length ? 'Choose another status or clear your search.' : 'Create a course to add it to your instructor portfolio.'}</p><button type="button" onClick={() => { setQuery(''); setFilter('All'); setPage(1); }}>Clear filters</button></div>
        )}
      </section>
      <p className="course-management-footnote"><Sparkles size={13} /> Course ownership and status are provided by the authenticated Express API. Learner analytics are not displayed because GAP-09 remains unresolved.</p>
    </div>
  );
}

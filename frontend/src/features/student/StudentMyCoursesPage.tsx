import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, GraduationCap, Search, Sparkles } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import { getMyEnrollments, studentDashboardQueryKeys } from '../../services/api/studentDashboardApi';
import type { StudentEnrollment } from '../../services/api/studentDashboardApi';
import { useAuthStore } from '../../store/useAuthStore';
import { formatEnrollmentDate, getEnrollmentStatus, normalizeProgressPercent } from './studentDashboardModel';
import { filterStudentEnrollments, getStudentMyCoursesCounts } from './studentMyCoursesModel';
import type { StudentMyCoursesFilter } from './studentMyCoursesModel';
import '../../styles/student-my-courses.css';
import '../../styles/student-my-courses-design-v1.css';

type CourseCategory = string | null;

function CourseIcon({ category }: { category: CourseCategory }) {
  const value = category?.toLocaleLowerCase() ?? '';
  return value.includes('data') || value.includes('database')
    ? <GraduationCap size={24} />
    : <BookOpen size={24} />;
}

function CourseCard({ enrollment }: { enrollment: StudentEnrollment }) {
  const { course, progress, enrolled_at: enrolledAt } = enrollment;
  const percent = normalizeProgressPercent(progress.percent);
  const category = course.category?.trim() || 'Uncategorized';
  const description = course.description?.trim() || 'No course description has been provided.';
  const lessonSummary = progress.total_lectures > 0
    ? `${progress.completed_lectures} of ${progress.total_lectures} lessons`
    : 'Lesson count unavailable';
  const status = getEnrollmentStatus(enrollment);
  const courseActionPath = progress.total_lectures > 0
    ? `/student/courses/${encodeURIComponent(course.id)}/learn`
    : `/courses/${encodeURIComponent(course.id)}`;
  const courseActionLabel = progress.total_lectures === 0
    ? 'View course details'
    : percent >= 100 ? 'Review course' : 'Continue learning';

  return (
    <article className="student-my-course-card">
      <div className="student-my-course-art"><CourseIcon category={course.category} /><span>{category}</span></div>
      <div className="student-my-course-body">
        <div className="student-my-course-meta"><span>{status}</span><strong>{percent}%</strong></div>
        <h3>{course.title}</h3>
        <p>{description}</p>
        <div
          className="student-my-course-progress"
          role="progressbar"
          aria-label={`${course.title} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        ><span style={{ width: `${percent}%` }} /></div>
        <div className="student-my-course-details">
          <span><BookOpen size={14} /> {lessonSummary}</span>
          <span><GraduationCap size={14} /> {course.difficulty?.trim() || 'Difficulty not specified'}</span>
        </div>
        <div className="student-my-course-footer">
          <small>Enrolled: {formatEnrollmentDate(enrolledAt)}</small>
          <Link to={courseActionPath}>
            {courseActionLabel} <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function StudentMyCoursesPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StudentMyCoursesFilter>('all');
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const enrollmentsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId),
    staleTime: 30_000,
  });

  const enrollments = enrollmentsQuery.data?.enrollments ?? [];
  const counts = useMemo(() => getStudentMyCoursesCounts(enrollments), [enrollments]);
  const visibleEnrollments = useMemo(
    () => filterStudentEnrollments(enrollments, search, filter),
    [enrollments, search, filter],
  );

  const errorMessage = enrollmentsQuery.isError
    ? getApiErrorMessage(enrollmentsQuery.error, 'We could not load your enrollments.')
    : '';

  return (
    <div className="screen-page student-my-courses-page">
      <header className="student-my-courses-hero">
        <div>
          <span className="student-my-courses-eyebrow"><Sparkles size={13} /> YOUR LEARNING LIBRARY</span>
          <h1>My courses</h1>
          <p>Pick up where you left off or explore a course you've joined.</p>
        </div>
        <div className="student-my-courses-hero-art" aria-hidden="true"><GraduationCap size={58} /></div>
      </header>

      <section className="student-my-courses-summary" aria-label="Course summary">
        <article><span>Enrolled courses</span><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : counts.enrolled}</strong><small>Your active account</small></article>
        <article><span>In progress</span><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : counts.inProgress}</strong><small>Keep learning</small></article>
        <article><span>Completed</span><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : counts.completed}</strong><small>Finished courses</small></article>
      </section>

      <section className="student-my-courses-content" aria-labelledby="student-my-courses-list-title">
        <div className="student-my-courses-heading">
          <div><span>YOUR ENROLLMENTS</span><h2 id="student-my-courses-list-title">Continue learning</h2></div>
          <Link to="/courses" className="student-my-courses-explore">Explore courses <ArrowRight size={15} /></Link>
        </div>

        <div className="student-my-courses-toolbar">
          <label className="student-my-courses-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your courses" aria-label="Search your courses" /></label>
          <div className="student-my-courses-filters" aria-label="Filter courses">
            <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All ({counts.enrolled})</button>
            <button type="button" className={filter === 'in-progress' ? 'active' : ''} onClick={() => setFilter('in-progress')}>In progress ({counts.inProgress})</button>
            <button type="button" className={filter === 'completed' ? 'active' : ''} onClick={() => setFilter('completed')}>Completed ({counts.completed})</button>
          </div>
        </div>

        {enrollmentsQuery.isPending ? <p className="student-my-courses-state" role="status">Loading your enrollments…</p> : null}
        {enrollmentsQuery.isError ? (
          <div className="student-my-courses-state" role="alert">
            <p>{errorMessage}</p>
            <button type="button" onClick={() => void enrollmentsQuery.refetch()}>Try again</button>
          </div>
        ) : null}
        {!enrollmentsQuery.isPending && !enrollmentsQuery.isError && visibleEnrollments.length ? (
          <div className="student-my-courses-grid">
            {visibleEnrollments.map((enrollment) => <CourseCard key={enrollment.id} enrollment={enrollment} />)}
          </div>
        ) : null}
        {!enrollmentsQuery.isPending && !enrollmentsQuery.isError && !visibleEnrollments.length ? (
          <div className="student-my-courses-empty">
            <span><BookOpen size={25} /></span>
            <h3>{enrollments.length ? 'No matching courses' : 'Your learning journey starts here'}</h3>
            <p>{enrollments.length ? 'Try another search or filter.' : 'Explore the catalogue and enroll in an available free course to see it here.'}</p>
            <Link to="/courses">Explore course catalogue <ArrowRight size={15} /></Link>
          </div>
        ) : null}
      </section>
      <p className="student-my-courses-note">Enrollment and progress are loaded from your account. Updates are saved by the LMS.</p>
    </div>
  );
}

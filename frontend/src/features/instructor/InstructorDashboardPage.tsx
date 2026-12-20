import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  Code2,
  GraduationCap,
  Layers3,
  Plus,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore';
import { getApiErrorMessage } from '../../services/api/client';
import {
  getManagedInstructorCourses,
  instructorCoursesQueryKeys,
} from '../../services/api/instructorCoursesApi';
import {
  formatManagedCourseUpdatedAt,
  getCourseArtworkTone,
  managedCourseStatusLabel,
} from './instructorCoursesModel';

const COURSE_QUERY_PARAMS = { page: 1, limit: 50, sort: 'newest' as const };

type IconTone = 'violet' | 'cyan' | 'green' | 'amber';

const quickActions: Array<{
  label: string;
  detail: string;
  icon: LucideIcon;
  to: string;
  tone: IconTone;
}> = [
  { label: 'Create new course', detail: 'Start a course in the LMS', icon: Plus, to: '/instructor/courses/new', tone: 'violet' },
  { label: 'Manage my courses', detail: 'Review course records and status', icon: BookOpen, to: '/instructor/courses', tone: 'cyan' },
  { label: 'Assignments and quizzes', detail: 'Create and review assessments', icon: CheckCircle2, to: '/instructor/operations', tone: 'amber' },
  { label: 'Course announcements', detail: 'Manage learner updates', icon: ArrowUpRight, to: '/instructor/operations', tone: 'green' },
];

function CourseSymbol({ category }: { category: string | null }) {
  const tone = getCourseArtworkTone(category);
  const Icon = tone === 'cyan' ? Layers3 : tone === 'green' ? Code2 : tone === 'amber' ? GraduationCap : BookOpen;
  return (
    <span className={`instructor-course-symbol instructor-course-symbol--${tone}`}>
      <Icon size={20} />
    </span>
  );
}

function InstructorHeroArtwork() {
  return (
    <div className="instructor-hero-art" aria-hidden="true">
      <span className="instructor-art-orbit instructor-art-orbit--one" />
      <span className="instructor-art-orbit instructor-art-orbit--two" />
      <div className="instructor-art-laptop">
        <div className="instructor-art-screen">
          <div className="instructor-art-screen-top"><span>V</span><i /><b /></div>
          <div className="instructor-art-screen-content">
            <div className="instructor-art-screen-title"><i /><span /><span /></div>
            <div className="instructor-art-chart">
              <svg viewBox="0 0 260 92" role="presentation" aria-hidden="true">
                <path d="M8 76 H252 M8 50 H252 M8 24 H252" />
                <polyline className="instructor-art-chart-line instructor-art-chart-line--one" points="8,69 48,54 88,57 128,35 168,41 208,17 252,23" />
                <polyline className="instructor-art-chart-line instructor-art-chart-line--two" points="8,81 48,73 88,62 128,67 168,49 208,55 252,39" />
              </svg>
            </div>
            <div className="instructor-art-screen-footer"><i /><i /><i /></div>
          </div>
        </div>
        <div className="instructor-art-laptop-base"><i /></div>
      </div>
      <div className="instructor-art-books"><i /><i /><i /></div>
      <div className="instructor-art-pencil"><i /></div>
    </div>
  );
}

export function InstructorDashboardPage() {
  const user = useAuthStore((state) => state.user);
  const userId = user?.id ?? '';
  const coursesQuery = useQuery({
    queryKey: instructorCoursesQueryKeys.list(userId, COURSE_QUERY_PARAMS),
    queryFn: () => getManagedInstructorCourses(COURSE_QUERY_PARAMS),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });

  const courses = coursesQuery.data?.courses ?? [];
  const totalCourses = coursesQuery.data?.pagination.total ?? 0;
  const approvedCount = courses.filter((course) => course.status === 'approved').length;
  const pendingCount = courses.filter((course) => course.status === 'pending').length;
  const changesRequestedCount = courses.filter((course) => course.status === 'rejected').length;
  const metrics = [
    { label: 'Managed courses', value: totalCourses, detail: 'Total records in your account', icon: BookOpen, tone: 'violet' as const },
    { label: 'Approved on this page', value: approvedCount, detail: 'Latest 50 course records', icon: CheckCircle2, tone: 'green' as const },
    { label: 'Pending review on this page', value: pendingCount, detail: 'Latest 50 course records', icon: Clock3, tone: 'amber' as const },
    { label: 'Changes requested on this page', value: changesRequestedCount, detail: 'Latest 50 course records', icon: GraduationCap, tone: 'cyan' as const },
  ];

  return (
    <div className="screen-page instructor-dashboard">
      <section className="instructor-welcome" aria-labelledby="instructor-dashboard-title">
        <div className="instructor-welcome-copy">
          <p className="instructor-eyebrow"><span /> INSTRUCTOR WORKSPACE</p>
          <h1 id="instructor-dashboard-title">Instructor <span>Dashboard</span></h1>
          <p>Manage your courses and teaching activities. This dashboard uses your authenticated account and live LMS course records.</p>
          <div className="instructor-welcome-meta">
            <span><GraduationCap size={15} /> Welcome back, {user?.full_name || 'Instructor'}</span>
            <i />
            <span><CheckCircle2 size={14} /> Connected to the LMS</span>
          </div>
        </div>
        <InstructorHeroArtwork />
        <span className="instructor-demo-label">LIVE LMS RECORDS · NO SAMPLE ACTIVITY</span>
      </section>

      <section className="instructor-metrics" aria-label="Live instructor course overview">
        {metrics.map(({ label, value, detail, icon: Icon, tone }) => (
          <article className={`instructor-metric-card instructor-metric-card--${tone}`} key={label}>
            <span className="instructor-metric-icon"><Icon size={21} /></span>
            <div>
              <strong>{coursesQuery.isPending || coursesQuery.isError ? '—' : value.toLocaleString('en-IN')}</strong>
              <span>{label}</span>
              <small>{coursesQuery.isError ? 'Not available' : coursesQuery.isPending ? 'Loading from the LMS' : detail}</small>
            </div>
          </article>
        ))}
      </section>

      <div className="instructor-dashboard-bottom-grid">
        <section className="instructor-panel instructor-courses-panel" aria-labelledby="instructor-live-courses-title">
          <div className="instructor-panel-heading">
            <div><p className="instructor-panel-eyebrow">YOUR COURSE PORTFOLIO</p><h2 id="instructor-live-courses-title">My courses <span>({coursesQuery.isPending || coursesQuery.isError ? '—' : totalCourses})</span></h2></div>
            <Link to="/instructor/courses" className="instructor-panel-link">View all <ArrowRight size={14} /></Link>
          </div>

          {coursesQuery.isPending ? (
            <div className="course-list-empty" role="status"><span><Clock3 size={22} /></span><h3>Loading your courses</h3><p>Retrieving your course records from the LMS.</p></div>
          ) : coursesQuery.isError ? (
            <div className="course-list-empty" role="alert"><span><BookOpen size={22} /></span><h3>Unable to load your courses</h3><p>{getApiErrorMessage(coursesQuery.error, 'The course list could not be loaded.')}</p><button type="button" onClick={() => void coursesQuery.refetch()}>Try again</button></div>
          ) : courses.length === 0 ? (
            <div className="course-list-empty"><span><BookOpen size={22} /></span><h3>No courses yet</h3><p>Your live course records will appear here after you create a course.</p><Link to="/instructor/courses/new" className="instructor-add-course-link"><Plus size={16} /> Create your first course</Link></div>
          ) : (
            <>
              <div className="instructor-course-list">
                {courses.slice(0, 5).map((course) => (
                  <article className="instructor-course-row" key={course.id}>
                    <CourseSymbol category={course.category} />
                    <div className="instructor-course-info">
                      <div className="instructor-course-title-row">
                        <h3>{course.title}</h3>
                        <span className={`instructor-course-status instructor-course-status--${course.status === 'approved' ? 'published' : 'draft'}`}>{managedCourseStatusLabel(course.status)}</span>
                      </div>
                      <p>{course.category || 'Category not set'} <span>·</span> {course.difficulty || 'Difficulty not set'} <span>·</span> {formatManagedCourseUpdatedAt(course.updated_at)}</p>
                    </div>
                    <Link to={`/instructor/courses/${encodeURIComponent(course.id)}/edit`} className="instructor-course-manage" aria-label={`Manage ${course.title}`}><ArrowUpRight size={17} /></Link>
                  </article>
                ))}
              </div>
              <Link to="/instructor/courses" className="instructor-add-course-link">View all courses <ArrowRight size={15} /></Link>
            </>
          )}
        </section>

        <section className="instructor-panel instructor-quick-panel" aria-labelledby="instructor-quick-actions-title">
          <div className="instructor-panel-heading">
            <div><p className="instructor-panel-eyebrow">INSTRUCTOR TOOLS</p><h2 id="instructor-quick-actions-title">Quick actions</h2></div>
            <span className="instructor-panel-heading-icon"><Sparkles size={17} /></span>
          </div>
          <div className="instructor-quick-grid">
            {quickActions.map(({ label, detail, icon: Icon, to, tone }) => (
              <Link className={`instructor-quick-action instructor-quick-action--${tone}`} to={to} key={label}>
                <span><Icon size={19} /></span>
                <strong>{label}</strong>
                <small>{detail}</small>
                <ArrowUpRight className="instructor-quick-arrow" size={15} />
              </Link>
            ))}
          </div>
        </section>

        <section className="instructor-panel instructor-insights-panel" aria-labelledby="instructor-data-status-title">
          <div className="instructor-panel-heading">
            <div><p className="instructor-panel-eyebrow">DATA AVAILABILITY</p><h2 id="instructor-data-status-title">Platform insights</h2></div>
            <span className="instructor-panel-heading-icon"><GraduationCap size={17} /></span>
          </div>
          <p className="instructor-panel-footnote">Course ownership, titles and review statuses are loaded from the authenticated backend.</p>
          <div className="instructor-insight-list">
            <div className="instructor-insight-row"><span><CheckCircle2 size={16} /></span><strong>Course records</strong><b>Live</b></div>
            <div className="instructor-insight-row"><span><Clock3 size={16} /></span><strong>Review status</strong><b>Live</b></div>
            <div className="instructor-insight-row"><span><BookOpen size={16} /></span><strong>Learner analytics</strong><b>Unavailable</b></div>
          </div>
          <p className="instructor-panel-footnote">Learner analytics are not displayed because the platform's analytics definitions remain unresolved (GAP-09). No sample figures are shown.</p>
        </section>
      </div>

      <div className="instructor-dashboard-footer-note"><Sparkles size={13} /> Dashboard course figures reflect live API records. Learner progress and activity figures are not fabricated or displayed.</div>
    </div>
  );
}

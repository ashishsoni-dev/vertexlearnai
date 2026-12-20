import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Code2,
  Database,
  Flame,
  GraduationCap,
  ListChecks,
  Play,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { LearningCompanion } from '../../components/illustrations/LearningCompanion';
import { getApiErrorMessage } from '../../services/api/client';
import {
  getMyEnrollments,
  getMyRecommendations,
  getMyStreak,
  studentDashboardQueryKeys,
} from '../../services/api/studentDashboardApi';
import type { StudentEnrollment } from '../../services/api/studentDashboardApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  formatEnrollmentDate,
  getEnrollmentStatus,
  getStudentDashboardStats,
  normalizeProgressPercent,
} from './studentDashboardModel';
import '../../styles/student-visual-contrast-refinement.css';
import '../../styles/student-dashboard-icon-accent-light-v1.css';

const metricIcons: Record<string, LucideIcon> = {
  courses: BookOpen,
  lessons: CheckCircle2,
  progress: Target,
  streak: Flame,
};

function CourseSymbol({ category }: { category: string | null }) {
  const normalizedCategory = category?.toLowerCase() ?? '';
  const Icon = normalizedCategory.includes('data') || normalizedCategory.includes('database')
    ? Database
    : Code2;

  return <Icon size={25} strokeWidth={1.9} />;
}

function CourseProgressCard({ enrollment, index }: { enrollment: StudentEnrollment; index: number }) {
  const { course, progress } = enrollment;
  const percent = normalizeProgressPercent(progress.percent);
  const accent = index % 2 === 0 ? 'violet' : 'cyan';
  const status = getEnrollmentStatus(enrollment);
  const activityRecorded = enrollment.lecture_progress.some((item) => (
    item.watched_seconds > 0 || item.completed || item.last_watched_at !== null
  ));
  const progressMessage = status === 'COMPLETED'
    ? 'You have completed this course.'
    : activityRecorded
      ? 'Your learning progress is saved to your account.'
      : 'You are enrolled and ready to begin.';

  return (
    <article className="student-course-card">
      <div className={`student-course-art student-course-art--${accent}`}>
        <span className="student-course-art-glow" />
        <CourseSymbol category={course.category} />
        <span className="student-course-art-tag">{course.category ?? 'Course'}</span>
      </div>

      <div className="student-course-card-body">
        <div className="student-course-card-topline">
          <span className="student-course-status"><span /> {status}</span>
          <span className="student-course-percent">{percent}%</span>
        </div>
        <h3>{course.title}</h3>
        <p className="student-course-current-lesson">{progressMessage}</p>

        <div
          className="student-progress-track"
          role="progressbar"
          aria-label={`${course.title} completion`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span style={{ width: `${percent}%` }} />
        </div>

        <div className="student-course-card-footer">
          <span><BookOpen size={14} /> {progress.completed_lectures}/{progress.total_lectures} lessons</span>
          <span><CalendarDays size={14} /> {formatEnrollmentDate(enrollment.enrolled_at)}</span>
        </div>
      </div>
    </article>
  );
}

function StudentHeroArtwork() {
  return (
    <div className="student-hero-art" aria-hidden="true">
      <span className="student-hero-orbit student-hero-orbit--one" />
      <span className="student-hero-orbit student-hero-orbit--two" />
      <div className="student-hero-screen">
        <div className="student-hero-screen-top"><span>V</span><i /><b /></div>
        <div className="student-hero-screen-body">
          <div className="student-hero-screen-sidebar">
            <i /><i /><i />
          </div>

          <div className="student-hero-screen-content">
            <div className="student-hero-screen-heading">
              <div>
                <strong>YOUR COURSE LIBRARY</strong>
                <span>Learning modules</span>
              </div>
              <b><BookOpen size={15} /></b>
            </div>

            <div className="student-hero-video">
              <div className="student-hero-video-visual">
                <span className="student-hero-code-mark">&lt;/&gt;</span>
                <div className="student-hero-code-lines">
                  <i /><i /><i /><i />
                </div>
                <div className="student-hero-code-panel">
                  <span>LESSON MATERIAL</span>
                  <i /><i /><b />
                </div>
              </div>
              <span className="student-hero-play"><Play size={20} fill="currentColor" /></span>
              <span className="student-hero-video-duration">LEARN</span>
              <span className="student-hero-video-shine" />
            </div>

            <div className="student-hero-screen-meta">
              <strong>Learning at your pace</strong>
              <span>COURSE CONTENT</span>
            </div>
            <div className="student-hero-screen-progress"><span /></div>
            <div className="student-hero-screen-footer">
              <span>YOUR ACCOUNT</span>
              <span>YOUR PROGRESS</span>
            </div>
          </div>
        </div>
      </div>
      <div className="student-dashboard-companion-wrap">
        <LearningCompanion size="100%" animated />
      </div>
      <span className="student-hero-float student-hero-float--top"><Sparkles size={14} /> AI learning support</span>
      <span className="student-hero-float student-hero-float--bottom"><BookOpen size={14} /> Learn at your pace</span>
    </div>
  );
}

export function StudentDashboardPage() {
  const user = useAuthStore((state) => state.user);
  const userId = user?.id ?? '';
  const firstName = user?.full_name.trim().split(/\s+/)[0] || 'Student';

  const enrollmentsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId),
  });
  const streakQuery = useQuery({
    queryKey: studentDashboardQueryKeys.streak(userId),
    queryFn: getMyStreak,
    enabled: Boolean(userId),
  });
  const recommendationsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.recommendations(userId),
    queryFn: getMyRecommendations,
    enabled: Boolean(userId),
  });

  const enrollments = enrollmentsQuery.data?.enrollments ?? [];
  const stats = getStudentDashboardStats(enrollments);
  const streak = streakQuery.data?.streak;
  const recommendations = recommendationsQuery.data?.recommendations ?? [];
  const sourceCourse = recommendationsQuery.data?.source_course;

  const metricValues = [
    {
      key: 'courses',
      label: 'Courses in progress',
      value: enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : String(stats.inProgressCourses),
      note: enrollmentsQuery.isPending
        ? 'Loading your enrollments'
        : enrollmentsQuery.isError
          ? 'Enrollment data unavailable'
          : `${stats.enrolledCourses} enrolled course${stats.enrolledCourses === 1 ? '' : 's'}`,
    },
    {
      key: 'lessons',
      label: 'Lessons completed',
      value: enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : String(stats.lessonsCompleted),
      note: enrollmentsQuery.isPending
        ? 'Loading your lesson totals'
        : enrollmentsQuery.isError
          ? 'Lesson data unavailable'
          : `${stats.totalLessons} lessons across enrolled courses`,
    },
    {
      key: 'progress',
      label: 'Overall progress',
      value: enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : `${stats.averageProgressPercent}%`,
      note: 'Average of your enrolled-course progress',
    },
    {
      key: 'streak',
      label: 'Learning streak',
      value: streakQuery.isPending || streakQuery.isError
        ? '—'
        : `${streak?.current_streak ?? 0} day${streak?.current_streak === 1 ? '' : 's'}`,
      note: streakQuery.isError
        ? 'Activity data unavailable'
        : streakQuery.isPending
          ? 'Loading your activity'
          : `Longest: ${streak?.longest_streak ?? 0} days`,
    },
  ];

  const progressRingValue = enrollmentsQuery.isError ? 0 : stats.averageProgressPercent;

  return (
    <div className="screen-page student-dashboard">
      <section className="student-dashboard-welcome" aria-labelledby="student-dashboard-title">
        <div className="student-dashboard-welcome-copy">
          <p className="student-dashboard-eyebrow"><span /> STUDENT OVERVIEW</p>
          <h1 id="student-dashboard-title">
            Welcome back, <span>{firstName}!</span>
          </h1>
          <h2>Keep learning, <span>keep growing.</span></h2>
          <p>Your courses, learning progress and activity from your VertexLearn account.</p>
          <div className="student-dashboard-actions">
            <Link to="/courses" className="student-dashboard-primary-action">
              <BookOpen size={18} /> Explore courses <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        <StudentHeroArtwork />
        <span className="student-dashboard-demo-label"><Sparkles size={12} /> YOUR LMS ACCOUNT</span>
      </section>

      <section className="student-dashboard-metrics" aria-label="Learning statistics">
        {metricValues.map((metric) => {
          const Icon = metricIcons[metric.key];
          return (
            <article className="student-metric-card" key={metric.key}>
              <span className={`student-metric-icon student-metric-icon--${metric.key}`}>
                <Icon size={21} />
              </span>
              <div className="student-metric-copy">
                <strong>{metric.value}</strong>
                <span>{metric.label}</span>
                <small>{metric.note}</small>
              </div>
            </article>
          );
        })}
      </section>

      <div className="student-dashboard-content-grid">
        <div className="student-dashboard-main-column">
          <section className="student-dashboard-panel student-continue-panel">
            <div className="student-section-heading">
              <div>
                <p className="student-section-eyebrow">YOUR ENROLLMENTS</p>
                <h2>Your courses</h2>
              </div>
            </div>

            {enrollmentsQuery.isPending ? (
              <div className="student-course-grid" aria-label="Loading your courses">
                <div className="student-course-skeleton" />
                <div className="student-course-skeleton" />
              </div>
            ) : null}

            {enrollmentsQuery.isError ? (
              <div className="student-inline-state" role="alert">
                <p>{getApiErrorMessage(enrollmentsQuery.error, 'We could not load your enrollments.')}</p>
                <button type="button" onClick={() => void enrollmentsQuery.refetch()}>Try again</button>
              </div>
            ) : null}

            {!enrollmentsQuery.isPending && !enrollmentsQuery.isError && enrollments.length === 0 ? (
              <div className="student-inline-state">
                <p>You have not enrolled in any courses yet.</p>
                <Link to="/courses">Explore the course catalogue</Link>
              </div>
            ) : null}

            {!enrollmentsQuery.isPending && !enrollmentsQuery.isError && enrollments.length > 0 ? (
              <div className="student-course-grid">
                {enrollments.map((enrollment, index) => (
                  <CourseProgressCard key={enrollment.id} enrollment={enrollment} index={index} />
                ))}
              </div>
            ) : null}
          </section>

          <div className="student-dashboard-secondary-grid">
            <section className="student-dashboard-panel student-study-panel">
              <div className="student-section-heading student-section-heading--compact">
                <div>
                  <p className="student-section-eyebrow">YOUR LEARNING SNAPSHOT</p>
                  <h2>Study progress</h2>
                </div>
                <span className="student-panel-icon"><TrendingUp size={17} /></span>
              </div>

              <div className="student-study-progress-body">
                <div
                  className="student-progress-ring"
                  style={{
                    background: `conic-gradient(var(--color-primary) ${progressRingValue}%, var(--color-surface-3) ${progressRingValue}% 100%)`,
                  }}
                  role="img"
                  aria-label={enrollmentsQuery.isPending || enrollmentsQuery.isError
                    ? 'Course progress unavailable'
                    : `${stats.averageProgressPercent}% average progress across enrolled courses`}
                >
                  <div className="student-progress-ring-inner">
                    <strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : `${stats.averageProgressPercent}%`}</strong>
                    <span>Progress</span>
                  </div>
                </div>

                <div className="student-study-stats">
                  <div><BookOpen size={16} /><span>Lessons completed</span><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : `${stats.lessonsCompleted}/${stats.totalLessons}`}</strong></div>
                  <div><Timer size={16} /><span>Study time</span><strong>Not available</strong></div>
                  <div><Target size={16} /><span>Weekly goal</span><strong>Not available</strong></div>
                </div>
              </div>
              <p className="student-study-footnote">Course progress and lesson totals come from your LMS enrollments. Study-time and weekly-goal tracking are not currently provided by the backend.</p>
            </section>

            <section className="student-dashboard-panel student-tasks-panel">
              <div className="student-section-heading student-section-heading--compact">
                <div>
                  <p className="student-section-eyebrow">STAY ON TRACK</p>
                  <h2>Upcoming tasks</h2>
                </div>
              </div>
              <div className="student-inline-state">
                <p>Assignment and quiz reminders will appear here when the Student assessment feeds are connected.</p>
              </div>
            </section>
          </div>
        </div>

        <aside className="student-dashboard-aside">
          <section className="student-ai-tutor-card">
            <div className="student-ai-card-topline">
              <span className="student-ai-icon"><BrainCircuit size={21} /></span>
              <span className="student-ai-status"><i /> DEMO ASSISTANT</span>
            </div>
            <p className="student-section-eyebrow">LEARNING SUPPORT</p>
            <h2>Your AI Tutor</h2>
            <p className="student-ai-description">Need help with a topic? The AI Tutor interface is available while its server integration is being connected.</p>

            <div className="student-ai-message">
              <span><Sparkles size={16} /></span>
              <p>The Tutor preview uses sample content. Live AI responses are not enabled.</p>
            </div>

            <div className="student-ai-quick-actions">
              <Link to="/student/ai-tutor?prompt=explain"><BookOpen size={15} /> Explain a concept</Link>
              <Link to="/student/ai-tutor?prompt=quiz"><ListChecks size={15} /> Practise with a quiz</Link>
              <Link to="/student/ai-tutor?prompt=summary"><GraduationCap size={15} /> Summarise a lesson</Link>
              <Link to="/student/ai-tutor?prompt=study-plan"><CalendarDays size={15} /> Plan my study week</Link>
            </div>

            <Link to="/student/ai-tutor" className="student-ai-main-action">
              Open AI Tutor preview <ArrowRight size={16} />
            </Link>
            <small className="student-ai-disclaimer">Live AI integration is a later Phase 4 workstream. Provider calls remain disabled.</small>
          </section>

          <section className="student-streak-card">
            <div className="student-streak-icon"><Flame size={19} /></div>
            <div>
              <strong>{streakQuery.isPending
                ? 'Loading learning activity'
                : streakQuery.isError
                  ? 'Learning activity unavailable'
                  : `Current streak: ${streak?.current_streak ?? 0} day${streak?.current_streak === 1 ? '' : 's'}`}</strong>
              <p>{streakQuery.isPending
                ? 'Retrieving your account activity.'
                : streakQuery.isError
                  ? getApiErrorMessage(streakQuery.error, 'Your learning streak could not be loaded.')
                  : `Longest streak: ${streak?.longest_streak ?? 0} days. Activity dates use ${streak?.timezone ?? 'UTC'}.`}</p>
              {streakQuery.isError ? <button type="button" onClick={() => void streakQuery.refetch()}>Try again</button> : null}
            </div>
          </section>
        </aside>
      </div>

      <section className="student-dashboard-panel student-recommended-panel">
        <div className="student-section-heading">
          <div>
            <p className="student-section-eyebrow">A GOOD NEXT STEP</p>
            <h2>Recommended for you</h2>
          </div>
          <Link to="/courses" className="student-text-link">Explore all courses <ArrowRight size={15} /></Link>
        </div>

        {recommendationsQuery.isPending ? <p className="student-recommendation-loading">Loading recommendations based on your quiz results...</p> : null}
        {recommendationsQuery.isError ? (
          <div className="student-inline-state" role="alert">
            <p>{getApiErrorMessage(recommendationsQuery.error, 'Your recommendations could not be loaded.')}</p>
            <button type="button" onClick={() => void recommendationsQuery.refetch()}>Try again</button>
          </div>
        ) : null}
        {!recommendationsQuery.isPending && !recommendationsQuery.isError && recommendations.length === 0 ? (
          <p className="student-recommendation-loading">No recommendations yet. Complete a quiz and have any required written-answer review finalized to receive suggestions.</p>
        ) : null}

        {!recommendationsQuery.isPending && !recommendationsQuery.isError && recommendations.length > 0 ? (
          <div className="student-recommended-grid">
            {recommendations.map((recommendation) => (
              <article className="student-recommended-course" key={recommendation.id}>
                <span className="student-recommended-icon"><BookOpen size={22} /></span>
                <div className="student-recommended-copy">
                  <span>{sourceCourse
                    ? `BASED ON ${sourceCourse.average_quiz_percent}% QUIZ AVERAGE IN ${sourceCourse.title}`
                    : 'RECOMMENDED COURSE'}</span>
                  <h3>{recommendation.course_title}</h3>
                  <p>{recommendation.reason}</p>
                </div>
                <Link to="/courses" aria-label={`Browse the course catalogue for ${recommendation.course_title}`}>
                  <ArrowRight size={17} />
                </Link>
              </article>
            ))}
          </div>
        ) : null}
        <p className="student-demo-footnote">Recommendations come from reviewed quiz results and eligible free courses returned by the LMS.</p>
      </section>
    </div>
  );
}

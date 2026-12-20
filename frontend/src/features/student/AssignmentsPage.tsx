import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Info,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  assessmentQueryKeys,
  getCourseQuizzes,
  getMyAssignment,
  getMyAssignments,
  getMyQuizAttempts,
} from '../../services/api/assessmentsApi';
import type { CourseQuizSummary } from '../../services/api/assessmentsApi';
import { getMyEnrollments, studentDashboardQueryKeys } from '../../services/api/studentDashboardApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  formatAssessmentDueLabel,
  getAssignmentSubmissionLabel,
  getLatestQuizAttemptByQuiz,
  getQuizAttemptLabel,
  isAssignmentComplete,
  isQuizAttemptComplete,
} from './studentAssessmentsModel';
import '../../styles/assignments-quizzes.css';
import '../../styles/assignment-grading.css';
import '../../styles/student-assignments-design-v1.css';

type AssessmentTab = 'all' | 'assignments' | 'quizzes' | 'completed';

type AssignmentTask = {
  kind: 'assignment';
  id: string;
  title: string;
  courseTitle: string;
  description: string;
  dueLabel: string;
  status: string;
  isComplete: boolean;
};

type QuizTask = {
  kind: 'quiz';
  id: string;
  title: string;
  courseTitle: string;
  moduleTitle: string;
  description: string;
  dueLabel: string;
  status: string;
  isComplete: boolean;
};

type AssessmentTask = AssignmentTask | QuizTask;
type CourseQuizWithCourse = CourseQuizSummary & { courseTitle: string };

const tabs: { id: AssessmentTab; label: string; icon: typeof ClipboardList }[] = [
  { id: 'all', label: 'All Tasks', icon: ListChecks },
  { id: 'assignments', label: 'Assignments', icon: FileText },
  { id: 'quizzes', label: 'Quizzes', icon: ClipboardCheck },
  { id: 'completed', label: 'Completed', icon: CheckCircle2 },
];

export function AssignmentsPage() {
  const [activeTab, setActiveTab] = useState<AssessmentTab>('all');
  const userId = useAuthStore((state) => state.user?.id ?? '');

  const enrollmentsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId),
    staleTime: 30_000,
  });
  const assignmentsQuery = useQuery({
    queryKey: assessmentQueryKeys.assignments(userId),
    queryFn: getMyAssignments,
    enabled: Boolean(userId),
    staleTime: 30_000,
  });
  const attemptsQuery = useQuery({
    queryKey: assessmentQueryKeys.quizAttempts(userId),
    queryFn: getMyQuizAttempts,
    enabled: Boolean(userId),
    staleTime: 15_000,
  });

  const enrollments = enrollmentsQuery.data?.enrollments ?? [];
  const assignments = assignmentsQuery.data?.assignments ?? [];
  const courseQuizQueries = useQueries({
    queries: enrollments.map((enrollment) => ({
      queryKey: assessmentQueryKeys.courseQuizzes(userId, enrollment.course.id),
      queryFn: () => getCourseQuizzes(enrollment.course.id),
      enabled: Boolean(userId),
      staleTime: 30_000,
    })),
  });
  const assignmentDetailQueries = useQueries({
    queries: assignments.map((assignment) => ({
      queryKey: assessmentQueryKeys.assignmentDetail(userId, assignment.id),
      queryFn: () => getMyAssignment(assignment.id),
      enabled: Boolean(userId),
      staleTime: 15_000,
    })),
  });

  const quizzes = useMemo<CourseQuizWithCourse[]>(
    () => courseQuizQueries.flatMap((query, index) => (query.data?.quizzes ?? []).map((quiz) => ({
      ...quiz,
      courseTitle: enrollments[index]?.course.title ?? 'Course',
    }))),
    [courseQuizQueries, enrollments],
  );
  const attemptList = attemptsQuery.data?.attempts ?? [];
  const latestAttemptByQuiz = useMemo(() => getLatestQuizAttemptByQuiz(attemptList), [attemptList]);

  const tasks = useMemo<AssessmentTask[]>(() => {
    const assignmentTasks: AssignmentTask[] = assignments.map((assignment, index) => {
      const detailQuery = assignmentDetailQueries[index];
      const submission = detailQuery?.data?.my_submission;
      return {
        kind: 'assignment',
        id: assignment.id,
        title: assignment.title,
        courseTitle: assignment.course_title,
        description: assignment.instructions,
        dueLabel: formatAssessmentDueLabel(assignment.due_date),
        status: detailQuery?.isPending
          ? 'Checking submission'
          : detailQuery?.isError
            ? 'Status unavailable'
            : getAssignmentSubmissionLabel(submission),
        isComplete: isAssignmentComplete(submission),
      };
    });

    const quizTasks: QuizTask[] = quizzes.map((quiz) => {
      const latestAttempt = latestAttemptByQuiz.get(quiz.id);
      return {
        kind: 'quiz',
        id: quiz.id,
        title: quiz.title,
        courseTitle: quiz.courseTitle,
        moduleTitle: quiz.module_title,
        description: quiz.description ?? '',
        dueLabel: 'No due date specified',
        status: getQuizAttemptLabel(latestAttempt?.status),
        isComplete: isQuizAttemptComplete(latestAttempt?.status),
      };
    });

    return [...assignmentTasks, ...quizTasks];
  }, [assignments, assignmentDetailQueries, quizzes, latestAttemptByQuiz, enrollments]);

  const completedCount = tasks.filter((task) => task.isComplete).length;
  const availableQuizzes = quizzes.filter((quiz) => !isQuizAttemptComplete(latestAttemptByQuiz.get(quiz.id)?.status));
  const visibleTasks = tasks.filter((task) => {
    if (activeTab === 'assignments') return task.kind === 'assignment' && !task.isComplete;
    if (activeTab === 'quizzes') return task.kind === 'quiz' && !task.isComplete;
    if (activeTab === 'completed') return task.isComplete;
    return !task.isComplete;
  });

  const mainLoading = enrollmentsQuery.isPending || assignmentsQuery.isPending || attemptsQuery.isPending
    || courseQuizQueries.some((query) => query.isPending)
    || assignmentDetailQueries.some((query) => query.isPending);
  const apiError = enrollmentsQuery.error ?? assignmentsQuery.error ?? attemptsQuery.error
    ?? courseQuizQueries.find((query) => query.isError)?.error
    ?? assignmentDetailQueries.find((query) => query.isError)?.error;
  const errorMessage = apiError
    ? getApiErrorMessage(apiError, 'Some assessment information could not be loaded.')
    : '';
  const completedQuizAttempts = attemptList.filter((attempt) => isQuizAttemptComplete(attempt.status));
  const completedQuizCount = Array.from(latestAttemptByQuiz.values()).filter((attempt) => isQuizAttemptComplete(attempt.status)).length;

  return (
    <div className="screen-page assessments-page">
      <section className="assessments-hero">
        <div className="assessments-hero-copy">
          <span className="assessments-hero-icon"><ClipboardList size={27} /></span>
          <div>
            <p className="assessments-eyebrow">YOUR LEARNING CHECKPOINTS</p>
            <h1>Assignments <span>&amp; Quizzes</span></h1>
            <p>Review assigned work and complete published quizzes in your enrolled courses.</p>
          </div>
        </div>
        <div className="assessments-hero-art" aria-hidden="true">
          <div className="assessments-art-orbit assessments-art-orbit-one" />
          <div className="assessments-art-orbit assessments-art-orbit-two" />
          <div className="assessments-art-paper"><i /><i /><i /></div>
          <div className="assessments-art-book assessments-art-book-one" />
          <div className="assessments-art-book assessments-art-book-two" />
          <div className="assessments-art-pencil" />
        </div>
        <span className="assessments-demo-chip"><CheckCircle2 size={13} /> ACCOUNT DATA</span>
      </section>

      {errorMessage ? <div className="assessment-demo-note" role="alert"><AlertCircle size={15} /><span>{errorMessage} Available records are still shown where possible.</span></div> : null}

      <nav className="assessment-tabs" aria-label="Assessment filters">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            className={`assessment-tab${activeTab === id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(id)}
            aria-pressed={activeTab === id}
          >
            <Icon size={17} />
            {label}
            {id === 'completed' ? <span className="assessment-tab-count">{completedCount}</span> : null}
          </button>
        ))}
      </nav>

      <div className="assessments-layout">
        <div className="assessments-main-column">
          <section className="assessment-panel task-panel">
            <div className="assessment-panel-heading">
              <div>
                <p className="assessment-panel-eyebrow">STAY ON TRACK</p>
                <h2>{activeTab === 'completed' ? 'Completed Work' : 'My Tasks'}</h2>
              </div>
              <span className="assessment-count-pill">{activeTab === 'completed' ? `${visibleTasks.length} completed` : `${visibleTasks.length} to do`}</span>
            </div>

            {mainLoading ? <div className="assessment-empty-state" role="status"><span><BookOpen size={24} /></span><h3>Loading your assessments</h3><p>Fetching assignments, published quizzes and your latest attempts.</p></div> : null}

            {!mainLoading && visibleTasks.length > 0 ? (
              <div className="assessment-task-list">
                {visibleTasks.map((task) => {
                  const isAssignment = task.kind === 'assignment';
                  const Icon = isAssignment ? FileText : ClipboardCheck;
                  const statusClass = task.status.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
                  return (
                    <article className="assessment-task-card" key={`${task.kind}-${task.id}`}>
                      <span className={`assessment-task-icon ${isAssignment ? 'is-assignment' : 'is-quiz'}`}><Icon size={21} /></span>
                      <div className="assessment-task-copy">
                        <div className="assessment-task-kind">{isAssignment ? 'ASSIGNMENT' : 'PUBLISHED QUIZ'}</div>
                        <h3>{task.title}</h3>
                        <p>{task.courseTitle}{!isAssignment && task.moduleTitle ? ` · ${task.moduleTitle}` : ''}</p>
                        {isAssignment && task.description ? <p className="assessment-task-description">{task.description}</p> : null}
                      </div>
                      <div className="assessment-task-actions">
                        <span className="assessment-due-label"><CalendarDays size={13} /> {task.dueLabel}</span>
                        <span className={`assessment-task-status status-${statusClass}`}>{task.status}</span>
                        {isAssignment ? (
                          <span className="assessment-policy-lock" title="Uploads are disabled pending the approved upload policy"><Info size={14} /> File submission unavailable</span>
                        ) : (
                          <Link to={`/student/quizzes/${task.id}`} className="assessment-primary-button">
                            {task.status === 'In progress' ? 'Start new attempt' : 'Start quiz'} <ArrowRight size={14} />
                          </Link>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : null}

            {!mainLoading && visibleTasks.length === 0 ? (
              <div className="assessment-empty-state">
                <span><CheckCircle2 size={24} /></span>
                <h3>{activeTab === 'completed' ? 'No completed work yet' : "You're all caught up"}</h3>
                <p>{activeTab === 'completed' ? 'Submitted assignments and finished quiz attempts will appear here.' : 'No records match this filter. Check another tab or explore your enrolled courses.'}</p>
              </div>
            ) : null}
          </section>

          <section className="assessment-panel recent-panel">
            <div className="assessment-panel-heading">
              <div><p className="assessment-panel-eyebrow">YOUR RECENT ACTIVITY</p><h2>Quiz Attempts</h2></div>
              <span className="recent-panel-caption">Latest account records</span>
            </div>
            {completedQuizAttempts.length ? (
              <div className="recent-submission-list">
                {completedQuizAttempts.slice(0, 5).map((attempt) => (
                  <article className="recent-submission-row" key={attempt.id}>
                    <span className="recent-submission-check"><CheckCircle2 size={17} /></span>
                    <div className="recent-submission-copy">
                      <h3>{attempt.quiz_title}</h3>
                      <p>{attempt.course_title} · {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString() : 'Submission date unavailable'}</p>
                    </div>
                    <span className={`recent-submission-result result-${attempt.status === 'reviewed' ? 'success' : 'neutral'}`}>
                      {attempt.score_points === null ? attempt.status : `${attempt.score_points} points · ${attempt.status}`}
                    </span>
                  </article>
                ))}
              </div>
            ) : <div className="assessment-empty-state compact"><p>No completed quiz attempts are recorded yet.</p></div>}
          </section>
        </div>

        <aside className="assessments-aside">
          <section className="assessment-panel assessment-quiz-panel">
            <div className="assessment-panel-heading">
              <div><p className="assessment-panel-eyebrow">QUICK PRACTICE</p><h2>Quiz Centre</h2></div>
              <span className="assessment-panel-icon"><ClipboardCheck size={19} /></span>
            </div>
            <div className="quiz-progress-summary">
              <div className="quiz-progress-ring" style={{ background: `conic-gradient(var(--color-primary) ${(quizzes.length ? completedQuizCount / quizzes.length : 0) * 100}%, rgba(149, 139, 202, .16) 0)` }}>
                <div><strong>{completedQuizCount}</strong><span>of {quizzes.length}</span></div>
              </div>
              <div><strong>Quiz attempts completed</strong><p>Results are calculated and recorded by the LMS.</p></div>
            </div>
            <div className="quiz-up-next">
              <span className="quiz-up-next-label">UP NEXT</span>
              <h3>{availableQuizzes[0]?.title ?? 'No available quizzes'}</h3>
              {availableQuizzes[0] ? (
                <>
                  <p><BookOpen size={13} /> {availableQuizzes[0].module_title}</p>
                  <Link to={`/student/quizzes/${availableQuizzes[0].id}`} className="assessment-primary-button assessment-wide-button">{latestAttemptByQuiz.get(availableQuizzes[0].id)?.status === 'in_progress' ? 'Start new attempt' : 'Start quiz'} <ArrowRight size={15} /></Link>
                </>
              ) : <p>Published quizzes for your enrollments will appear here.</p>}
            </div>
            <div className="quiz-guideline"><AlertCircle size={16} /><p>Objective answers are graded by the server. Written answers remain pending until an Instructor reviews them.</p></div>
          </section>

          <section className="assessment-help-card">
            <span className="assessment-help-icon"><Sparkles size={19} /></span>
            <p className="assessment-panel-eyebrow">NEED A HINT?</p>
            <h2>Learn through your questions.</h2>
            <p>Ask the AI Tutor to explain a concept before you submit an assignment or start a quiz.</p>
            <Link to="/student/ai-tutor">Open AI Tutor <ArrowRight size={15} /></Link>
          </section>

          <div className="assessment-demo-note"><Award size={15} /><span>Assignment file uploads remain disabled until GAP-12 is resolved. Quiz and attempt records above are loaded from your account.</span></div>
        </aside>
      </div>
    </div>
  );
}

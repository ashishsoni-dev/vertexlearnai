import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FileText,
  GraduationCap,
  Megaphone,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import { generateAiLectureQuizDraft, type AiQuizDraftResponse } from '../../services/api/aiLearningToolsApi';
import {
  createInstructorCourseAnnouncement,
  createInstructorAssignment,
  createInstructorQuiz,
  getInstructorAssignmentSubmissions,
  getInstructorCourseAnnouncements,
  getInstructorCourseAssignments,
  getInstructorCourseQuizzes,
  getInstructorQuizReviews,
  gradeInstructorAssignmentSubmission,
  instructorOperationsQueryKeys,
  reviewInstructorQuizAnswer,
} from '../../services/api/instructorOperationsApi';
import type { InstructorQuizQuestionType } from '../../services/api/instructorOperationsApi';
import { getManagedInstructorCourse, instructorCourseBuilderQueryKeys } from '../../services/api/instructorCourseBuilderApi';
import { getManagedInstructorCourses, instructorCoursesQueryKeys } from '../../services/api/instructorCoursesApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  parseAssignmentRubric,
  formatInstructorOperationDate,
  getRubricDescription,
  sumInstructorQuizPoints,
  toAssignmentDueDate,
  toInstructorQuizQuestionInput,
  validateInstructorQuizQuestion,
  validateInstructorQuizTotal,
  type InstructorQuizQuestionDraft,
} from './instructorOperationsModel';
import '../../styles/instructor-operations-live.css';

type OperationsTab = 'assignments' | 'quizzes' | 'announcements';
const tabs: Array<{ id: OperationsTab; label: string; icon: typeof ClipboardList }> = [
  { id: 'assignments', label: 'Assignments', icon: ClipboardList },
  { id: 'quizzes', label: 'Manual quizzes', icon: ClipboardCheck },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
];

function EmptyState({ title, message }: { title: string; message: string }) {
  return <div className="operations-live-empty"><BookOpen size={22} /><strong>{title}</strong><span>{message}</span></div>;
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="operations-live-error" role="alert">
      <AlertCircle size={19} /><span>{message}</span><button type="button" onClick={retry}>Retry</button>
    </div>
  );
}

function createEmptyQuestion(type: InstructorQuizQuestionType = 'mcq'): InstructorQuizQuestionDraft {
  return {
    id: crypto.randomUUID(),
    text: '',
    type,
    points: 1,
    options: type === 'short_answer' ? [] : [0, 1, 2, 3].map((index) => ({
      id: crypto.randomUUID(),
      text: '',
      isCorrect: index === 0,
    })),
  };
}

export function InstructorOperationsPage() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const [activeTab, setActiveTab] = useState<OperationsTab>('assignments');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [announcementCourseId, setAnnouncementCourseId] = useState('');

  const [showAssignmentForm, setShowAssignmentForm] = useState(false);
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [assignmentInstructions, setAssignmentInstructions] = useState('');
  const [assignmentRubric, setAssignmentRubric] = useState('{}');
  const [assignmentDueDate, setAssignmentDueDate] = useState('');
  const [assignmentFeedback, setAssignmentFeedback] = useState('');

  const [quizTitle, setQuizTitle] = useState('');
  const [quizDescription, setQuizDescription] = useState('');
  const [publishQuizAtCreation, setPublishQuizAtCreation] = useState(false);
  const [quizModuleId, setQuizModuleId] = useState('');
  const [quizLectureId, setQuizLectureId] = useState('');
  const [aiQuizQuestionCount, setAiQuizQuestionCount] = useState(5);
  const [aiQuizDraft, setAiQuizDraft] = useState<AiQuizDraftResponse | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<InstructorQuizQuestionDraft[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<InstructorQuizQuestionDraft>(() => createEmptyQuestion());
  const [quizFeedback, setQuizFeedback] = useState('');

  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [announcementFeedback, setAnnouncementFeedback] = useState('');

  const coursesQuery = useQuery({
    queryKey: instructorCoursesQueryKeys.list(userId, { page: 1, limit: 50, sort: 'newest' }),
    queryFn: () => getManagedInstructorCourses({ page: 1, limit: 50, sort: 'newest' }),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });
  const courses = coursesQuery.data?.courses ?? [];
  const selectedCourse = courses.find((course) => course.id === selectedCourseId) ?? null;
  const approvedCourses = useMemo(() => courses.filter((course) => course.status === 'approved'), [courses]);

  useEffect(() => {
    if (!selectedCourseId && courses[0]) setSelectedCourseId(courses[0].id);
    else if (selectedCourseId && !courses.some((course) => course.id === selectedCourseId)) setSelectedCourseId(courses[0]?.id ?? '');
  }, [courses, selectedCourseId]);
  useEffect(() => {
    if (!announcementCourseId && approvedCourses[0]) setAnnouncementCourseId(approvedCourses[0].id);
    else if (announcementCourseId && !approvedCourses.some((course) => course.id === announcementCourseId)) setAnnouncementCourseId(approvedCourses[0]?.id ?? '');
  }, [approvedCourses, announcementCourseId]);

  const courseDetailQuery = useQuery({
    queryKey: instructorCourseBuilderQueryKeys.detail(userId, selectedCourseId),
    queryFn: () => getManagedInstructorCourse(selectedCourseId),
    enabled: Boolean(userId && selectedCourseId),
    staleTime: 30_000,
  });
  const modules = courseDetailQuery.data?.modules ?? [];
  useEffect(() => {
    if (!modules.length) {
      setQuizModuleId('');
      return;
    }
    if (!modules.some((module) => module.id === quizModuleId)) setQuizModuleId(modules[0]?.id ?? '');
  }, [modules, quizModuleId]);
  const selectedQuizModule = modules.find((module) => module.id === quizModuleId);
  const quizLectures = selectedQuizModule?.lectures ?? [];
  useEffect(() => {
    if (!quizLectures.length) {
      setQuizLectureId('');
      return;
    }
    if (!quizLectures.some((lecture) => lecture.id === quizLectureId)) setQuizLectureId(quizLectures[0]?.id ?? '');
  }, [quizLectures, quizLectureId]);
  useEffect(() => {
    setAiQuizDraft(null);
  }, [selectedCourseId, quizModuleId, quizLectureId]);

  const assignmentsQuery = useQuery({
    queryKey: instructorOperationsQueryKeys.assignments(userId, selectedCourseId),
    queryFn: () => getInstructorCourseAssignments(selectedCourseId),
    enabled: Boolean(userId && selectedCourseId),
    staleTime: 15_000,
  });
  const assignments = assignmentsQuery.data?.assignments ?? [];
  useEffect(() => {
    if (!assignments.length) setSelectedAssignmentId('');
    else if (!assignments.some((assignment) => assignment.id === selectedAssignmentId)) setSelectedAssignmentId(assignments[0]?.id ?? '');
  }, [assignments, selectedAssignmentId]);

  const submissionsQuery = useQuery({
    queryKey: instructorOperationsQueryKeys.submissions(userId, selectedAssignmentId),
    queryFn: () => getInstructorAssignmentSubmissions(selectedAssignmentId),
    enabled: Boolean(userId && selectedAssignmentId),
    staleTime: 10_000,
  });
  const submissions = submissionsQuery.data?.submissions ?? [];

  const quizzesQuery = useQuery({
    queryKey: instructorOperationsQueryKeys.quizzes(userId, selectedCourseId),
    queryFn: () => getInstructorCourseQuizzes(selectedCourseId),
    enabled: Boolean(userId && selectedCourseId),
    staleTime: 15_000,
  });
  const quizzes = quizzesQuery.data?.quizzes ?? [];
  useEffect(() => {
    if (!quizzes.length) setSelectedQuizId('');
    else if (!quizzes.some((quiz) => quiz.id === selectedQuizId)) setSelectedQuizId(quizzes[0]?.id ?? '');
  }, [quizzes, selectedQuizId]);

  const reviewsQuery = useQuery({
    queryKey: instructorOperationsQueryKeys.quizReviews(userId, selectedQuizId),
    queryFn: () => getInstructorQuizReviews(selectedQuizId),
    enabled: Boolean(userId && selectedQuizId),
    staleTime: 10_000,
  });
  const reviews = reviewsQuery.data?.reviews ?? [];

  const announcementsQuery = useQuery({
    queryKey: instructorOperationsQueryKeys.announcements(userId, announcementCourseId),
    queryFn: () => getInstructorCourseAnnouncements(announcementCourseId),
    enabled: Boolean(userId && announcementCourseId),
    staleTime: 15_000,
  });
  const announcements = announcementsQuery.data?.announcements ?? [];

  const createAssignmentMutation = useMutation({
    mutationFn: createInstructorAssignment,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: instructorOperationsQueryKeys.assignments(userId, selectedCourseId) });
      setAssignmentFeedback('Assignment created in the LMS. File uploads remain disabled under GAP-12.');
      setAssignmentTitle('');
      setAssignmentInstructions('');
      setAssignmentRubric('{}');
      setAssignmentDueDate('');
      setShowAssignmentForm(false);
    },
  });
  const gradeAssignmentMutation = useMutation({
    mutationFn: ({ submissionId, grade, feedback }: { submissionId: string; grade: number; feedback: string }) =>
      gradeInstructorAssignmentSubmission(submissionId, { grade, feedback: feedback || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: instructorOperationsQueryKeys.submissions(userId, selectedAssignmentId) });
    },
  });
  const createQuizMutation = useMutation({
    mutationFn: createInstructorQuiz,
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: instructorOperationsQueryKeys.quizzes(userId, selectedCourseId) });
      setSelectedQuizId(response.quiz.id);
      setQuizFeedback(response.quiz.is_published ? 'Quiz created and published in the LMS.' : 'Quiz saved to the LMS as unpublished.');
      setQuizTitle('');
      setQuizDescription('');
      setPublishQuizAtCreation(false);
      setQuizQuestions([]);
    },
  });
  const generateAiQuizDraftMutation = useMutation({
    mutationFn: (lectureId: string) => generateAiLectureQuizDraft(lectureId, aiQuizQuestionCount),
    onSuccess: async (response) => {
      setAiQuizDraft(response);
      await queryClient.invalidateQueries({ queryKey: instructorOperationsQueryKeys.quizzes(userId, selectedCourseId) });
      setQuizFeedback(`AI-generated quiz ${response.quiz_id} was saved in the LMS as unpublished. Review the saved questions below; this workspace does not yet support editing or publishing this AI draft.`);
    },
  });
  const reviewQuizMutation = useMutation({
    mutationFn: ({ answerId, pointsAwarded }: { answerId: string; pointsAwarded: number }) => reviewInstructorQuizAnswer(answerId, pointsAwarded),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: instructorOperationsQueryKeys.quizReviews(userId, selectedQuizId) });
    },
  });
  const createAnnouncementMutation = useMutation({
    mutationFn: ({ courseId, title, content }: { courseId: string; title: string; content: string }) =>
      createInstructorCourseAnnouncement(courseId, { title, content }),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: instructorOperationsQueryKeys.announcements(userId, announcementCourseId) });
      setAnnouncementFeedback(`Announcement published. The LMS created in-app notifications for ${response.notified_students} enrolled learner(s); email delivery is not verified here.`);
      setAnnouncementTitle('');
      setAnnouncementContent('');
    },
  });

  const pendingAssignmentReviews = submissions.filter((submission) => submission.grade === null).length;
  const assignmentCount = assignments.length;
  const quizCount = quizzes.length;
  const totalQuestions = quizQuestions.length;
  const totalQuestionPoints = sumInstructorQuizPoints(quizQuestions);

  const handleCreateAssignment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCourseId || !assignmentTitle.trim() || !assignmentInstructions.trim()) return;
    const rubricResult = parseAssignmentRubric(assignmentRubric);
    if (!rubricResult.rubric) {
      setAssignmentFeedback(rubricResult.error ?? 'Enter a valid rubric JSON object.');
      return;
    }
    const dueDate = toAssignmentDueDate(assignmentDueDate);
    if (assignmentDueDate && !dueDate) {
      setAssignmentFeedback('The due date and time is invalid.');
      return;
    }
    setAssignmentFeedback('');
    createAssignmentMutation.mutate({
      course_id: selectedCourseId,
      title: assignmentTitle.trim(),
      instructions: assignmentInstructions.trim(),
      rubric: rubricResult.rubric,
      due_date: dueDate,
    });
  };

  const handleAddQuestion = () => {
    if (quizQuestions.length >= 100) {
      setQuizFeedback('A quiz cannot contain more than 100 questions.');
      return;
    }
    const validationMessage = validateInstructorQuizQuestion(currentQuestion);
    if (validationMessage) {
      setQuizFeedback(validationMessage);
      return;
    }
    setQuizQuestions((current) => [...current, currentQuestion]);
    setCurrentQuestion(createEmptyQuestion());
    setQuizFeedback('Question added to the local manual quiz draft. Save the quiz to persist these manual questions. AI-generated quizzes are separate saved records.');
  };

  const handleCreateQuiz = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!quizTitle.trim() || !selectedCourseId || !quizModuleId) return;
    const totalValidation = validateInstructorQuizTotal(quizQuestions);
    if (totalValidation) {
      setQuizFeedback(totalValidation);
      return;
    }
    setQuizFeedback('');
    createQuizMutation.mutate({
      module_id: quizModuleId,
      title: quizTitle.trim(),
      description: quizDescription.trim() || null,
      is_published: publishQuizAtCreation,
      questions: quizQuestions.map(toInstructorQuizQuestionInput),
    });
  };

  const handleReviewAnswer = (event: FormEvent<HTMLFormElement>, answerId: string, maxPoints: number) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const pointsAwarded = Number(form.get('points_awarded'));
    if (!Number.isFinite(pointsAwarded) || pointsAwarded < 0 || pointsAwarded > maxPoints) return;
    reviewQuizMutation.mutate({ answerId, pointsAwarded });
  };

  const handleCreateAnnouncement = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!announcementCourseId || !announcementTitle.trim() || !announcementContent.trim()) return;
    setAnnouncementFeedback('');
    createAnnouncementMutation.mutate({
      courseId: announcementCourseId,
      title: announcementTitle.trim(),
      content: announcementContent.trim(),
    });
  };

  const mutationError =
    createAssignmentMutation.error ?? gradeAssignmentMutation.error ?? createQuizMutation.error ?? generateAiQuizDraftMutation.error ?? reviewQuizMutation.error ?? createAnnouncementMutation.error;

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentTab: OperationsTab) => {
    const currentIndex = tabs.findIndex((tab) => tab.id === currentTab);
    let nextIndex: number;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    setActiveTab(nextTab.id);
    document.getElementById(`operations-tab-${nextTab.id}`)?.focus();
  };

  return (
    <div className="screen-page instructor-operations-page instructor-operations-live">
      <section className="operations-hero">
        <div className="operations-hero-copy">
          <p className="operations-eyebrow"><span /> INSTRUCTOR WORKSPACE</p>
          <h1>Instructor <span>Operations</span></h1>
          <p>Manage your live assignments, manual quizzes, reviews and course announcements.</p>
          <div className="operations-hero-meta"><span><GraduationCap size={15} /> Instructor tools</span><i /><span><CheckCircle2 size={14} /> Connected to the LMS</span></div>
        </div>
        <div className="operations-hero-art" aria-hidden="true">
          <div className="operations-art-orbit operations-art-orbit--one" />
          <div className="operations-art-orbit operations-art-orbit--two" />
          <div className="operations-art-board"><ClipboardCheck size={52} /></div>
          <div className="operations-art-laptop"><div /><div /><div /><span><Sparkles size={18} /></span></div>
          <div className="operations-art-books"><i /><i /><i /></div>
          <span className="operations-art-spark operations-art-spark--one">✦</span>
          <span className="operations-art-spark operations-art-spark--two">✧</span>
        </div>
      </section>

      <div className="operations-summary-row">
        <div className="operations-summary-card"><span className="operations-summary-icon operations-summary-icon--violet"><ClipboardList size={18} /></span><div><strong>{coursesQuery.isPending ? '—' : coursesQuery.isError ? '—' : courses.length}</strong><span>Managed courses</span></div></div>
        <div className="operations-summary-card"><span className="operations-summary-icon operations-summary-icon--cyan"><ClipboardCheck size={18} /></span><div><strong>{assignmentsQuery.isPending ? '—' : assignmentCount}</strong><span>Assignments · selected course</span></div></div>
        <div className="operations-summary-card"><span className="operations-summary-icon operations-summary-icon--amber"><Clock3 size={18} /></span><div><strong>{submissionsQuery.isPending ? '—' : pendingAssignmentReviews}</strong><span>Ungraded submissions · selected assignment</span></div></div>
        <div className="operations-summary-card"><span className="operations-summary-icon operations-summary-icon--green"><Sparkles size={18} /></span><div><strong>{quizzesQuery.isPending ? '—' : quizCount}</strong><span>Quizzes · selected course</span></div></div>
      </div>

      <nav className="operations-tabs" role="tablist" aria-label="Instructor operations sections">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button type="button" role="tab" id={`operations-tab-${id}`} key={id} className={activeTab === id ? 'is-active' : ''} aria-selected={activeTab === id} tabIndex={activeTab === id ? 0 : -1} onClick={() => setActiveTab(id)} onKeyDown={(event) => handleTabKeyDown(event, id)}>
            <Icon size={17} /><span>{label}</span>
            {id === 'assignments' && pendingAssignmentReviews > 0 ? <small>{pendingAssignmentReviews}</small> : null}
            {id === 'quizzes' && reviews.length > 0 ? <small>{reviews.length}</small> : null}
          </button>
        ))}
      </nav>

      {mutationError ? <div className="operations-live-error" role="alert"><AlertCircle size={19} /><span>{getApiErrorMessage(mutationError, 'The operation could not be completed. Review the form and try again.')}</span></div> : null}

      {activeTab === 'assignments' ? (
        <section className="operations-grid operations-grid--single">
          <article className="operations-panel" role="tabpanel" aria-labelledby="operations-tab-assignments" tabIndex={0}>
            <div className="operations-panel-heading">
              <div><p className="operations-panel-kicker">ASSESSMENT WORKFLOW</p><h2><ClipboardList size={20} /> Assignments <span>({assignmentCount})</span></h2></div>
              <button type="button" className="operations-primary-button" onClick={() => setShowAssignmentForm((visible) => !visible)} disabled={!courses.length}><Plus size={16} /> {showAssignmentForm ? 'Close form' : 'Create assignment'}</button>
            </div>
            <div className="operations-live-course-select">
              <label className="operations-field"><span>Course</span><select value={selectedCourseId} onChange={(event) => { setSelectedCourseId(event.target.value); setSelectedAssignmentId(''); }} disabled={courses.length === 0}>{courses.map((course) => <option key={course.id} value={course.id}>{course.title} · {course.status}</option>)}</select></label>
              {selectedCourse ? <Link to={`/instructor/courses/${encodeURIComponent(selectedCourse.id)}/edit`}><BookOpen size={14} /> Manage curriculum <ArrowRight size={14} /></Link> : null}
            </div>
            {showAssignmentForm ? (
              <form className="operations-live-form" onSubmit={handleCreateAssignment}>
                <h3>Create assignment</h3>
                <label className="operations-field"><span>Title *</span><input value={assignmentTitle} onChange={(event) => setAssignmentTitle(event.target.value)} maxLength={200} required /></label>
                <label className="operations-field"><span>Instructions *</span><textarea value={assignmentInstructions} onChange={(event) => setAssignmentInstructions(event.target.value)} rows={3} maxLength={20_000} required /></label>
                <label className="operations-field"><span>Rubric (JSON object) *</span><textarea value={assignmentRubric} onChange={(event) => setAssignmentRubric(event.target.value)} rows={4} maxLength={10_000} required spellCheck={false} /></label>
                <label className="operations-field"><span>Due date and time (optional)</span><input type="datetime-local" value={assignmentDueDate} onChange={(event) => setAssignmentDueDate(event.target.value)} /></label>
                <p className="operations-live-note">The API accepts a JSON object for the rubric but does not define a canonical field schema. Provide the rubric as JSON. Learner file submission remains blocked under GAP-12.</p>
                {assignmentFeedback ? <p className="operations-form-message" role="status">{assignmentFeedback}</p> : null}
                <button type="submit" className="operations-primary-button" disabled={createAssignmentMutation.isPending || !selectedCourseId}>{createAssignmentMutation.isPending ? 'Saving…' : 'Save assignment'}</button>
              </form>
            ) : null}

            {coursesQuery.isPending || (Boolean(selectedCourseId) && assignmentsQuery.isPending) ? <div className="operations-live-loading" role="status">Loading course assignments…</div> : coursesQuery.isError ? <ErrorState message={getApiErrorMessage(coursesQuery.error, 'Could not load managed courses.')} retry={() => void coursesQuery.refetch()} /> : !courses.length ? <EmptyState title="No managed courses" message="Create a course in My Courses before creating assignments." /> : assignmentsQuery.isError ? <ErrorState message={getApiErrorMessage(assignmentsQuery.error, 'Could not load assignments.')} retry={() => void assignmentsQuery.refetch()} /> : assignments.length ? (
              <div className="operations-assignment-list">
                {assignments.map((assignment) => (
                  <div className={`operations-assignment-row${selectedAssignmentId === assignment.id ? ' is-selected' : ''}`} key={assignment.id}>
                    <span className="operations-row-icon"><FileText size={19} /></span>
                    <div className="operations-row-copy"><strong>{assignment.title}</strong><span>{assignment.due_date ? `Due ${formatInstructorOperationDate(assignment.due_date)}` : 'No deadline'} <i /> Created {formatInstructorOperationDate(assignment.created_at)}</span><small>{assignment.instructions}</small><small>{getRubricDescription(assignment.rubric)}</small></div>
                    <div className="operations-row-actions"><button type="button" className="operations-text-button" onClick={() => setSelectedAssignmentId(selectedAssignmentId === assignment.id ? '' : assignment.id)}>{selectedAssignmentId === assignment.id ? 'Close review' : 'View submissions'} <ArrowRight size={14} /></button></div>
                  </div>
                ))}
              </div>
            ) : <EmptyState title="No assignments for this course" message="Create an assignment to add a real assessment record to this course." />}

            {selectedAssignmentId ? (
              <div className="operations-review-submissions">
                <div className="operations-subsection-heading"><div><h3>Submission records</h3><p>Only records returned by the instructor submission API appear here.</p></div></div>
                {submissionsQuery.isPending ? <div className="operations-live-loading">Loading submission records…</div> : submissionsQuery.isError ? <ErrorState message={getApiErrorMessage(submissionsQuery.error, 'Could not load submissions.')} retry={() => void submissionsQuery.refetch()} /> : submissions.length ? submissions.map((submission) => (
                  <form className="operations-submission-card" key={submission.id} onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    const grade = Number(form.get('grade'));
                    const feedback = String(form.get('feedback') ?? '').trim();
                    if (Number.isFinite(grade) && grade >= 0 && grade <= 999.99) gradeAssignmentMutation.mutate({ submissionId: submission.id, grade, feedback });
                  }}>
                    <div className="operations-student-mini"><span>{submission.student.full_name.split(/\s+/).map((part) => part[0] ?? '').join('').slice(0, 2).toUpperCase()}</span><div><strong>{submission.student.full_name}</strong><small>Submitted {formatInstructorOperationDate(submission.submitted_at)}</small></div></div>
                    {submission.grade !== null ? <span className="operations-grade-pill">Graded · {submission.grade} points</span> : <span className="operations-pending-pill">Needs grading</span>}
                    {submission.original_file_name ? <p className="operations-live-note">File record: {submission.original_file_name}. File content is not available through the current API.</p> : null}
                    <label><span>Grade (points)</span><input name="grade" type="number" min="0" max="999.99" step="0.01" defaultValue={submission.grade ?? ''} required /></label>
                    <label className="operations-feedback-field"><span>Feedback</span><input name="feedback" maxLength={10_000} defaultValue={submission.feedback ?? ''} placeholder="Optional feedback" /></label>
                    <button type="submit" className="operations-small-primary" disabled={gradeAssignmentMutation.isPending}>{gradeAssignmentMutation.isPending ? 'Saving…' : 'Save grade'}</button>
                  </form>
                )) : <EmptyState title="No submission records" message="No learner submissions are recorded for this assignment. New file uploads remain disabled under GAP-12." />}
              </div>
            ) : null}
          </article>
        </section>
      ) : null}

      {activeTab === 'quizzes' ? (
        <section className="operations-grid operations-grid--single">
          <article className="operations-panel" role="tabpanel" aria-labelledby="operations-tab-quizzes" tabIndex={0}>
            <div className="operations-panel-heading"><div><p className="operations-panel-kicker">MANUAL ASSESSMENT BUILDER</p><h2><ClipboardCheck size={20} /> Manual quizzes <span>({quizCount})</span></h2></div></div>
            <div className="operations-live-course-select">
              <label className="operations-field"><span>Course</span><select value={selectedCourseId} onChange={(event) => { setSelectedCourseId(event.target.value); setSelectedQuizId(''); }} disabled={courses.length === 0}>{courses.map((course) => <option key={course.id} value={course.id}>{course.title} · {course.status}</option>)}</select></label>
              <span className="operations-live-inline-status">New quizzes are saved as unpublished</span>
            </div>
            <form className="operations-live-form" onSubmit={handleCreateQuiz}>
              <h3>Create a manual quiz</h3>
              <div className="operations-live-form-grid">
                <label className="operations-field"><span>Quiz title *</span><input value={quizTitle} onChange={(event) => setQuizTitle(event.target.value)} maxLength={200} required /></label>
                <label className="operations-field"><span>Module *</span><select value={quizModuleId} onChange={(event) => setQuizModuleId(event.target.value)} required disabled={courseDetailQuery.isPending || modules.length === 0}>{modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}</select></label>
              </div>
              <div className="operations-live-form-grid">
                <label className="operations-field"><span>Source lecture for AI draft</span><select value={quizLectureId} onChange={(event) => setQuizLectureId(event.target.value)} disabled={courseDetailQuery.isPending || quizLectures.length === 0}><option value="">Select a lecture</option>{quizLectures.map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.title}</option>)}</select></label>
                <label className="operations-field"><span>AI question count</span><select value={aiQuizQuestionCount} onChange={(event) => setAiQuizQuestionCount(Number(event.target.value))}><option value={5}>5 questions</option><option value={6}>6 questions</option><option value={8}>8 questions</option><option value={10}>10 questions</option></select></label>
              </div>
              <div className="operations-ai-quiz-generator">
                <div><strong><Sparkles size={16} /> AI-assisted quiz draft</strong><p>Creates a separate quiz record from indexed lecture material. It is saved as unpublished and requires Instructor review; AI never approves, publishes or grades it.</p></div>
                <button type="button" className="operations-outline-button" onClick={() => { if (quizLectureId) generateAiQuizDraftMutation.mutate(quizLectureId); }} disabled={!quizLectureId || generateAiQuizDraftMutation.isPending}>
                  {generateAiQuizDraftMutation.isPending ? 'Generating…' : `Generate ${aiQuizQuestionCount} questions`}
                </button>
              </div>
              {generateAiQuizDraftMutation.isError ? <ErrorState message={getApiErrorMessage(generateAiQuizDraftMutation.error, 'The AI quiz draft is temporarily unavailable.')} retry={() => { if (quizLectureId) generateAiQuizDraftMutation.mutate(quizLectureId); }} /> : null}
              {aiQuizDraft ? <div className="operations-ai-quiz-review" aria-live="polite">
                <div className="operations-subsection-heading"><div><h4>Saved AI quiz draft</h4><p>{aiQuizDraft.questions.length} question(s) · persisted quiz ID: {aiQuizDraft.quiz_id}</p></div><span className="operations-live-count">Unpublished · Review required</span></div>
                <ol>{aiQuizDraft.questions.map((question, index) => <li key={`${aiQuizDraft.quiz_id}:${index}`}>
                  <strong>{index + 1}. {question.question}</strong>
                  <ul>{question.options.map((option, optionIndex) => <li key={`${index}:${optionIndex}`} className={question.correct_option_indices.includes(optionIndex) ? 'is-correct' : ''}>{option}{question.correct_option_indices.includes(optionIndex) ? ' · suggested correct answer' : ''}</li>)}</ul>
                </li>)}</ol>
                <p className="operations-live-note">This AI quiz is already persisted as a separate unpublished LMS record. This screen provides a read-only content review; the current API does not provide an edit, approve or publish operation for AI-generated quiz records. It is never auto-published or graded.</p>
              </div> : null}
              <label className="operations-field"><span>Description (optional)</span><textarea value={quizDescription} onChange={(event) => setQuizDescription(event.target.value)} rows={2} maxLength={5_000} /></label>
              {courseDetailQuery.isError ? <ErrorState message={getApiErrorMessage(courseDetailQuery.error, 'Could not load course modules.')} retry={() => void courseDetailQuery.refetch()} /> : !courseDetailQuery.isPending && modules.length === 0 ? <p className="operations-live-note">This course has no modules yet. Add a module in <Link to={`/instructor/courses/${encodeURIComponent(selectedCourseId)}/edit`}>Course Builder</Link> before creating a quiz.</p> : null}
              <div className="operations-live-question-builder">
                <h4>Add a question</h4>
                <div className="operations-live-form-grid">
                  <label className="operations-field"><span>Question type</span><select value={currentQuestion.type} onChange={(event) => setCurrentQuestion(createEmptyQuestion(event.target.value as InstructorQuizQuestionType))}><option value="mcq">Multiple choice (one answer)</option><option value="multi_select">Multiple select</option><option value="short_answer">Short answer</option></select></label>
                  <label className="operations-field"><span>Points</span><input type="number" min="0.01" max="9999.99" step="0.01" value={currentQuestion.points} onChange={(event) => setCurrentQuestion((current) => ({ ...current, points: Number(event.target.value) }))} /></label>
                </div>
                <label className="operations-field"><span>Question text</span><textarea value={currentQuestion.text} onChange={(event) => setCurrentQuestion((current) => ({ ...current, text: event.target.value }))} rows={2} maxLength={5_000} /></label>
                {currentQuestion.type !== 'short_answer' ? <div className="operations-live-options">
                  {currentQuestion.options.map((option, index) => <label className="operations-live-option" key={option.id}>
                    <input type={currentQuestion.type === 'mcq' ? 'radio' : 'checkbox'} name="instructor-quiz-correct-option" checked={option.isCorrect} onChange={(event) => setCurrentQuestion((current) => ({
                      ...current,
                      options: current.options.map((item, itemIndex) => ({ ...item, isCorrect: current.type === 'mcq' ? itemIndex === index : itemIndex === index ? event.target.checked : item.isCorrect })),
                    }))} />
                    <input aria-label={`Answer option ${index + 1}`} value={option.text} maxLength={1_000} onChange={(event) => setCurrentQuestion((current) => ({ ...current, options: current.options.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item) }))} placeholder={`Answer option ${index + 1}`} />
                    <span>Correct</span>
                  </label>)}
                </div> : <p className="operations-live-note">Short answers are reviewed manually by the course Instructor after the learner submits the quiz.</p>}
                <div className="operations-live-question-actions"><button type="button" className="operations-outline-button" onClick={handleAddQuestion}><Plus size={15} /> Add question to quiz</button><span>{totalQuestions} added · {totalQuestionPoints.toFixed(2)} points</span></div>
                {quizQuestions.length ? <ol className="operations-question-draft-list">{quizQuestions.map((question, index) => <li key={question.id}><span>{index + 1}. {question.text}</span><small>{question.type.replace('_', ' ')} · {question.points} points</small><button type="button" onClick={() => setQuizQuestions((current) => current.filter((item) => item.id !== question.id))} aria-label={`Remove question ${index + 1}`}>Remove</button></li>)}</ol> : null}
              </div>
              {quizFeedback ? <p className="operations-form-message" role="status">{quizFeedback}</p> : null}
              <label className="operations-live-publish-toggle"><input type="checkbox" checked={publishQuizAtCreation} onChange={(event) => setPublishQuizAtCreation(event.target.checked)} /> <span>Publish immediately after creation</span></label>
              <p className="operations-live-note">This form creates a separate manual quiz. Quizzes remain unpublished unless you explicitly enable the checkbox. AI-generated quiz records are saved separately and remain read-only/unpublished because the current API has no edit, approve or publish operation for them.</p>
              <button type="submit" className="operations-primary-button" disabled={createQuizMutation.isPending || !selectedCourseId || !quizModuleId || !quizTitle.trim() || !quizQuestions.length}>{createQuizMutation.isPending ? 'Saving…' : publishQuizAtCreation ? 'Create and publish quiz' : 'Save unpublished quiz'}</button>
            </form>

            <div className="operations-live-subpanel">
              <div className="operations-subsection-heading"><div><h3>Course quizzes</h3><p>Published status and records are read from the LMS.</p></div></div>
              {!selectedCourseId ? <EmptyState title="No managed courses" message="Create a course in My Courses before adding quizzes." /> : quizzesQuery.isPending ? <div className="operations-live-loading">Loading quizzes…</div> : quizzesQuery.isError ? <ErrorState message={getApiErrorMessage(quizzesQuery.error, 'Could not load quizzes.')} retry={() => void quizzesQuery.refetch()} /> : quizzes.length ? <div className="operations-quiz-list">{quizzes.map((quiz) => <button type="button" key={quiz.id} className={`operations-quiz-row${selectedQuizId === quiz.id ? ' is-selected' : ''}`} onClick={() => setSelectedQuizId(quiz.id)}><span><strong>{quiz.title}</strong><small>{quiz.module_title} · {formatInstructorOperationDate(quiz.created_at)}</small></span><em className={quiz.is_published ? 'is-published' : ''}>{quiz.is_published ? 'Published' : 'Unpublished'}</em></button>)}</div> : <EmptyState title="No quizzes for this course" message="Create a manual quiz above to add a quiz record." />}
            </div>

            {selectedQuizId ? <div className="operations-live-subpanel">
              <div className="operations-subsection-heading"><div><h3>Short-answer review queue</h3><p>Instructor-only review of submitted short answers.</p></div><span className="operations-live-count">{reviews.length} pending</span></div>
              {reviewsQuery.isPending ? <div className="operations-live-loading">Loading pending reviews…</div> : reviewsQuery.isError ? <ErrorState message={getApiErrorMessage(reviewsQuery.error, 'Could not load quiz reviews.')} retry={() => void reviewsQuery.refetch()} /> : reviews.length ? reviews.map((review) => <form className="operations-live-review-card" key={review.answer_id} onSubmit={(event) => handleReviewAnswer(event, review.answer_id, review.question.max_points)}>
                <div className="operations-live-review-meta"><strong>{review.student.full_name}</strong><span>Submitted {formatInstructorOperationDate(review.submitted_at)}</span></div>
                <p className="operations-live-question-text">{review.question.text}</p>
                <blockquote>{review.text_answer || 'No written response was supplied.'}</blockquote>
                <div className="operations-live-review-controls"><label className="operations-field"><span>Points awarded (max {review.question.max_points})</span><input name="points_awarded" type="number" min="0" max={review.question.max_points} step="0.01" defaultValue="0" required /></label><button type="submit" className="operations-small-primary" disabled={reviewQuizMutation.isPending}>{reviewQuizMutation.isPending ? 'Saving…' : 'Submit review'}</button></div>
                <p className="operations-live-note">The API stores the awarded points and final correctness state. It does not accept written grading feedback.</p>
              </form>) : <EmptyState title="No pending short answers" message="There are currently no submitted short-answer responses awaiting review for this quiz." />}
            </div> : null}
          </article>
        </section>
      ) : null}

      {activeTab === 'announcements' ? (
        <section className="operations-grid operations-grid--single">
          <article className="operations-panel" role="tabpanel" aria-labelledby="operations-tab-announcements" tabIndex={0}>
            <div className="operations-panel-heading"><div><p className="operations-panel-kicker">COURSE COMMUNICATION</p><h2><Megaphone size={20} /> Announcements</h2></div></div>
            {approvedCourses.length ? <>
              <label className="operations-field operations-live-announcement-course"><span>Approved course</span><select value={announcementCourseId} onChange={(event) => setAnnouncementCourseId(event.target.value)}>{approvedCourses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
              <form className="operations-live-form" onSubmit={handleCreateAnnouncement}>
                <h3>Publish an announcement</h3>
                <label className="operations-field"><span>Title *</span><input value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.target.value)} minLength={3} maxLength={180} required /></label>
                <label className="operations-field"><span>Message *</span><textarea value={announcementContent} onChange={(event) => setAnnouncementContent(event.target.value)} rows={4} maxLength={10_000} required /></label>
                <p className="operations-live-note">The backend allows publishing only to approved courses. The server creates in-app notifications for enrolled learners. Email delivery is not confirmed by this screen.</p>
                {announcementFeedback ? <p className="operations-form-message" role="status">{announcementFeedback}</p> : null}
                <button type="submit" className="operations-primary-button" disabled={createAnnouncementMutation.isPending || !announcementCourseId}>{createAnnouncementMutation.isPending ? 'Publishing…' : <><Send size={15} /> Publish announcement</>}</button>
              </form>
              <div className="operations-live-subpanel">
                <div className="operations-subsection-heading"><div><h3>Published announcements</h3><p>Existing server records for the selected approved course.</p></div><span className="operations-live-count">{announcementsQuery.data?.pagination.total ?? 0} total</span></div>
                {announcementsQuery.isPending ? <div className="operations-live-loading">Loading announcements…</div> : announcementsQuery.isError ? <ErrorState message={getApiErrorMessage(announcementsQuery.error, 'Could not load announcements.')} retry={() => void announcementsQuery.refetch()} /> : announcements.length ? <div className="operations-announcement-list">{announcements.map((announcement) => <article className="operations-announcement-item" key={announcement.id}><div><strong>{announcement.title}</strong><small>{announcement.posted_by.full_name} · {formatInstructorOperationDate(announcement.created_at)}</small></div><p>{announcement.content}</p></article>)}</div> : <EmptyState title="No announcements yet" message="Publish the first course announcement using the form above." />}
              </div>
            </> : <EmptyState title="No approved courses" message="Announcements can only be published for courses whose server status is approved." />}
          </article>
        </section>
      ) : null}

      <section className="operations-live-blocked" aria-label="Unavailable instructor tools">
        <div><AlertCircle size={17} /><span><strong>Analytics unavailable:</strong> endpoints remain disabled under GAP-09 until metric formulas are approved.</span></div>
        <div><Sparkles size={17} /><span><strong>AI quiz controls restricted:</strong> generated quizzes are persisted as unpublished records for Instructor review. Editing, approval and publication are not available through the current AI-draft API.</span></div>
      </section>
      <p className="operations-live-footnote"><CheckCircle2 size={13} /> All displayed course, assignment, quiz, submission, review and announcement records come from authenticated Express APIs. Server-side ownership and tenant checks remain authoritative.</p>
    </div>
  );
}

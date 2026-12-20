import { create } from 'zustand';
import { demoAssignments } from '../fixtures/assessmentData.ts';
import { useNotificationStore } from './useNotificationStore.ts';
import { useStudentCourseStore } from './useStudentCourseStore.ts';

export type InstructorQuizQuestionType = 'MCQ' | 'Multi-select' | 'Short answer';
export type InstructorQuizStatus = 'Draft' | 'Pending review' | 'Approved in demo' | 'Rejected';

export interface InstructorSubmission {
  id: string;
  studentName: string;
  submittedAt: string;
  fileName: string;
  grade: number | null;
  feedback: string;
}

export interface InstructorAssignment {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  instructions: string;
  rubric: string;
  dueDate: string;
  status: 'Open' | 'Closed';
  submissions: InstructorSubmission[];
}

export interface InstructorQuizQuestion {
  id: string;
  text: string;
  type: InstructorQuizQuestionType;
  options: string[];
  correctAnswer: string;
}

export interface InstructorQuizShortAnswerReview {
  score: number;
  feedback: string;
  reviewedAt: string;
}

export interface InstructorQuizAttempt {
  id: string;
  studentName: string;
  submittedAt: string;
  objectiveScore: number;
  correctCount: number;
  objectiveQuestionCount: number;
  pendingReviewCount: number;
  answers: Record<string, string | string[]>;
  shortAnswerReviews?: Record<string, InstructorQuizShortAnswerReview>;
  finalScore?: number;
  reviewedAt?: string;
}

export interface InstructorQuiz {
  id: string;
  title: string;
  courseId: string;
  moduleId?: string;
  courseTitle: string;
  questions: InstructorQuizQuestion[];
  source: 'Manual' | 'AI sample';
  status: InstructorQuizStatus;
  updatedLabel: string;
  timeLimitMinutes?: number;
  attemptsAllowed?: number;
  passingScore?: number;
  attempts?: InstructorQuizAttempt[];
}

export interface InstructorAnnouncement {
  id: string;
  courseId: string;
  courseTitle: string;
  title: string;
  message: string;
  createdLabel: string;
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function isAssignmentDeadlinePassed(dateValue: string, now = new Date()) {
  const value = dateValue.trim();
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  let deadline: Date;

  if (isoDateOnly) {
    const [, year, month, day] = isoDateOnly;
    deadline = new Date(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999);
  } else {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return true;
    deadline = new Date(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 23, 59, 59, 999);
  }

  return Number.isNaN(deadline.getTime()) || now.getTime() > deadline.getTime();
}

function notifyEnrolledStudents(courseId: string, category: 'Announcement' | 'Assignment' | 'Feedback', title: string, message: string, href: string): boolean {
  const hasEnrollment = useStudentCourseStore.getState().enrollments.some((enrollment) => enrollment.courseId === courseId);
  if (!hasEnrollment) return false;
  useNotificationStore.getState().addNotification({ role: 'student', category, title, message, href });
  return true;
}

// Legacy student-facing sample assignments now share the same records as Instructor Operations.
// Their original IDs are preserved so existing student routes and UI continue to work.
const legacySampleAssignments: InstructorAssignment[] = demoAssignments.map((assignment) => ({
  id: assignment.id,
  title: assignment.title,
  courseId: assignment.courseId,
  courseTitle: assignment.courseTitle,
  instructions: assignment.instructions,
  rubric: '',
  dueDate: assignment.dueDate,
  status: 'Open',
  submissions: [],
}));

const starterAssignments: InstructorAssignment[] = [
  {
    id: 'assignment-rest-api',
    title: 'Build a REST API with Node.js',
    courseId: 'javascript-foundations',
    courseTitle: 'JavaScript Foundations',
    instructions: 'Create a small REST API with routes for listing, creating and updating resources. Include a short README explaining how to run it.',
    rubric: 'Correct routes and responses (40%); validation and error handling (30%); readable structure and README (30%).',
    dueDate: '2026-11-13',
    status: 'Open',
    submissions: [
      { id: 'submission-rahul', studentName: 'Rahul Kumar', submittedAt: 'Today · 09:42', fileName: 'rest-api-project.zip', grade: null, feedback: '' },
      { id: 'submission-priya', studentName: 'Priya Sharma', submittedAt: 'Yesterday · 18:16', fileName: 'node-api.zip', grade: 88, feedback: 'Clear route structure. Add one more validation case.' },
      { id: 'submission-aman', studentName: 'Aman Khatri', submittedAt: 'Yesterday · 14:05', fileName: 'api-assignment.zip', grade: null, feedback: '' },
    ],
  },
  {
    id: 'assignment-database',
    title: 'Database Design & Queries',
    courseId: 'react-application-design',
    courseTitle: 'React Application Design',
    instructions: 'Design a relational schema for a small content application and write five queries that answer the supplied questions.',
    rubric: 'Schema quality (35%); query correctness (45%); explanation (20%).',
    dueDate: '2026-11-18',
    status: 'Open',
    submissions: [
      { id: 'submission-neha', studentName: 'Neha Verma', submittedAt: 'Today · 08:25', fileName: 'database-design.pdf', grade: null, feedback: '' },
      { id: 'submission-rohan', studentName: 'Rohan Das', submittedAt: 'Nov 10 · 16:30', fileName: 'queries.sql', grade: null, feedback: '' },
    ],
  },
  {
    id: 'assignment-react-components',
    title: 'React Components Practice',
    courseId: 'react-application-design',
    courseTitle: 'React Application Design',
    instructions: 'Build a small interface from reusable components and demonstrate how props are passed between them.',
    rubric: 'Component reuse (40%); correct props (30%); responsive layout (30%).',
    dueDate: '2026-11-20',
    status: 'Open',
    submissions: [
      { id: 'submission-sana', studentName: 'Sana Ali', submittedAt: 'Nov 10 · 11:10', fileName: 'components-practice.zip', grade: 92, feedback: 'Good component boundaries and clear naming.' },
    ],
  },
];

const starterQuizzes: InstructorQuiz[] = [
  {
    id: 'quiz-js-basics',
    title: 'JavaScript Fundamentals Checkpoint',
    courseId: 'javascript-foundations',
    moduleId: 'javascript-foundations-module-1',
    courseTitle: 'JavaScript Foundations',
    source: 'Manual',
    status: 'Draft',
    updatedLabel: 'Updated today',
    questions: [
      { id: 'q-js-1', text: 'Which keyword declares a block-scoped variable that can be reassigned?', type: 'MCQ', options: ['var', 'let', 'const', 'static'], correctAnswer: 'let' },
      { id: 'q-js-2', text: 'Which values are falsy in JavaScript?', type: 'Multi-select', options: ['0', '""', '[]', 'null'], correctAnswer: '0, "", null' },
    ],
  },
  {
    id: 'quiz-react-state',
    title: 'React State & Props Review',
    courseId: 'react-application-design',
    moduleId: 'react-application-design-module-1',
    courseTitle: 'React Application Design',
    source: 'Manual',
    status: 'Approved in demo',
    updatedLabel: 'Updated yesterday',
    questions: [
      { id: 'q-react-1', text: 'What does a React state update trigger?', type: 'MCQ', options: ['A page reload', 'A re-render', 'A server restart', 'A new route'], correctAnswer: 'A re-render' },
    ],
  },
];

const starterAiDraft: InstructorQuiz = {
  id: 'ai-draft-js-module-2',
  title: 'JavaScript Basics — Auto Generated',
  courseId: 'javascript-foundations',
  moduleId: 'javascript-foundations-module-2',
  courseTitle: 'JavaScript Foundations',
  source: 'AI sample',
  status: 'Pending review',
  updatedLabel: 'Generated from Module 2 · Sample only',
  questions: [
    { id: 'ai-q-1', text: 'What is the purpose of a JavaScript function?', type: 'MCQ', options: ['Store styles', 'Group reusable instructions', 'Create a database', 'Load a CSS file'], correctAnswer: 'Group reusable instructions' },
    { id: 'ai-q-2', text: 'Which are JavaScript primitive types?', type: 'Multi-select', options: ['string', 'number', 'object', 'boolean'], correctAnswer: 'string, number, boolean' },
    { id: 'ai-q-3', text: 'What does the return statement do inside a function?', type: 'MCQ', options: ['Stops the browser', 'Sends a value back to the caller', 'Declares a variable', 'Creates a loop'], correctAnswer: 'Sends a value back to the caller' },
    { id: 'ai-q-4', text: 'In your own words, explain why const does not mean an object is deeply immutable.', type: 'Short answer', options: [], correctAnswer: 'A const binding cannot be reassigned, but object properties may still be changed.' },
    { id: 'ai-q-5', text: 'Which operator checks both value and type equality?', type: 'MCQ', options: ['==', '===', '=', '!='], correctAnswer: '===' },
  ],
};

const starterAnnouncements: InstructorAnnouncement[] = [
  { id: 'announcement-module', courseId: 'javascript-foundations', courseTitle: 'JavaScript Foundations', title: 'New module available: Working with APIs', message: 'Module 4 is ready. Review the examples and complete the practice activity before the next lesson.', createdLabel: 'Nov 10, 2026' },
  { id: 'announcement-deadline', courseId: 'react-application-design', courseTitle: 'React Application Design', title: 'Assignment deadline reminder', message: 'The React Components Practice assignment is due on Nov 20. Please check the rubric before submitting.', createdLabel: 'Nov 9, 2026' },
  { id: 'announcement-feedback', courseId: 'python-data-literacy', courseTitle: 'Python for Data Literacy', title: 'Feedback is available', message: 'Feedback for the latest practice task is available in your learning workspace.', createdLabel: 'Nov 7, 2026' },
];

interface InstructorOperationsState {
  assignments: InstructorAssignment[];
  quizzes: InstructorQuiz[];
  aiDrafts: InstructorQuiz[];
  announcements: InstructorAnnouncement[];
  addAssignment: (assignment: Omit<InstructorAssignment, 'id' | 'submissions'>) => boolean;
  submitAssignment: (assignmentId: string, submission: Omit<InstructorSubmission, 'id' | 'grade' | 'feedback'>) => boolean;
  gradeSubmission: (assignmentId: string, submissionId: string, grade: number, feedback: string) => void;
  addQuiz: (quiz: Omit<InstructorQuiz, 'id' | 'updatedLabel' | 'attempts'>) => void;
  publishQuiz: (quizId: string) => void;
  recordQuizAttempt: (quizId: string, attempt: Omit<InstructorQuizAttempt, 'id'>) => void;
  gradeQuizShortAnswer: (quizId: string, attemptId: string, questionId: string, score: number, feedback: string) => boolean;
  updateAiDraft: (draftId: string, updates: Partial<Pick<InstructorQuiz, 'title' | 'questions'>>) => void;
  approveAiDraft: (draftId: string) => void;
  rejectAiDraft: (draftId: string) => void;
  addAnnouncement: (announcement: Omit<InstructorAnnouncement, 'id' | 'createdLabel'>) => void;
}

/** Instructor Operations demo state. All actions are local and reset after a full refresh. */
export const useInstructorOperationsStore = create<InstructorOperationsState>((set) => ({
  assignments: [...starterAssignments, ...legacySampleAssignments],
  quizzes: starterQuizzes,
  aiDrafts: [starterAiDraft],
  announcements: starterAnnouncements,
  addAssignment: (assignment) => {
    set((state) => ({ assignments: [{ ...assignment, id: createId('assignment'), submissions: [] }, ...state.assignments] }));
    return notifyEnrolledStudents(
      assignment.courseId,
      'Assignment',
      'New assignment available',
      `${assignment.title} is now available in ${assignment.courseTitle}. Review the instructions and deadline in Assignments.`,
      '/student/assignments',
    );
  },
  submitAssignment: (assignmentId, submission) => {
    const assignment = useInstructorOperationsStore.getState().assignments.find((item) => item.id === assignmentId);
    if (!assignment || assignment.status !== 'Open' || isAssignmentDeadlinePassed(assignment.dueDate)) return false;
    if (assignment.submissions.some((item) => item.studentName === submission.studentName)) return false;

    set((state) => ({
      assignments: state.assignments.map((item) => item.id === assignmentId
        ? {
            ...item,
            submissions: [
              ...item.submissions,
              { ...submission, id: createId('submission'), grade: null, feedback: '' },
            ],
          }
        : item),
    }));

    // Notify the instructor only after the shared store accepts the submission.
    // Failed, late, closed, or duplicate submissions return above and send no notification.
    useNotificationStore.getState().addNotification({
      role: 'instructor',
      category: 'Assignment',
      title: 'New assignment submission',
      message: `${submission.studentName} submitted ${submission.fileName} for ${assignment.title} in ${assignment.courseTitle}.`,
      href: '/instructor/operations',
    });

    return true;
  },
  gradeSubmission: (assignmentId, submissionId, grade, feedback) => {
    const assignment = useInstructorOperationsStore.getState().assignments.find((item) => item.id === assignmentId);
    set((state) => ({
      assignments: state.assignments.map((item) => item.id !== assignmentId ? item : {
        ...item,
        submissions: item.submissions.map((submission) => submission.id === submissionId ? { ...submission, grade, feedback } : submission),
      }),
    }));
    if (assignment) notifyEnrolledStudents(assignment.courseId, 'Feedback', 'Assignment feedback updated', `Instructor feedback is available for ${assignment.title}.`, '/student/assignments');
  },
  addQuiz: (quiz) => set((state) => ({
    quizzes: [{
      ...quiz,
      id: createId('quiz'),
      updatedLabel: 'Created just now',
      timeLimitMinutes: quiz.timeLimitMinutes ?? 15,
      attemptsAllowed: quiz.attemptsAllowed ?? 1,
      passingScore: quiz.passingScore ?? 70,
      attempts: [],
    }, ...state.quizzes],
  })),
  publishQuiz: (quizId) => {
    const quiz = useInstructorOperationsStore.getState().quizzes.find((item) => item.id === quizId);
    if (!quiz || quiz.status !== 'Draft') return;
    set((state) => ({
      quizzes: state.quizzes.map((item) => item.id === quizId
        ? { ...item, status: 'Approved in demo', updatedLabel: 'Published to learners · Local demo' }
        : item),
    }));
    notifyEnrolledStudents(quiz.courseId, 'Assignment', 'New quiz available', `${quiz.title} is now available in ${quiz.courseTitle}.`, '/student/assignments');
  },
  recordQuizAttempt: (quizId, attempt) => {
    const quiz = useInstructorOperationsStore.getState().quizzes.find((item) => item.id === quizId);
    if (!quiz || quiz.status !== 'Approved in demo') return;
    const learnerAttempts = (quiz.attempts ?? []).filter((item) => item.studentName === attempt.studentName);
    if (learnerAttempts.length >= (quiz.attemptsAllowed ?? 1)) return;
    const initialFinalScore = attempt.pendingReviewCount === 0 && quiz.questions.length > 0
      ? Math.round((attempt.correctCount / quiz.questions.length) * 100)
      : undefined;
    const savedAttempt: InstructorQuizAttempt = {
      ...attempt,
      id: createId('quiz-attempt'),
      finalScore: initialFinalScore,
      shortAnswerReviews: {},
    };
    set((state) => ({
      quizzes: state.quizzes.map((item) => item.id === quizId
        ? { ...item, attempts: [...(item.attempts ?? []), savedAttempt] }
        : item),
    }));
    useNotificationStore.getState().addNotification({
      role: 'instructor',
      category: 'Assignment',
      title: 'New quiz attempt submitted',
      message: `${attempt.studentName} submitted ${quiz.title}.`,
      href: '/instructor/operations',
    });
  },
  gradeQuizShortAnswer: (quizId, attemptId, questionId, score, feedback) => {
    if (!Number.isFinite(score) || score < 0 || score > 100) return false;
    const currentQuiz = useInstructorOperationsStore.getState().quizzes.find((item) => item.id === quizId);
    const targetQuestion = currentQuiz?.questions.find((question) => question.id === questionId);
    const targetAttempt = currentQuiz?.attempts?.find((attempt) => attempt.id === attemptId);
    if (!currentQuiz || !targetQuestion || targetQuestion.type !== 'Short answer' || !targetAttempt) return false;
    const learnerAnswer = targetAttempt.answers[questionId];
    if (typeof learnerAnswer !== 'string' || !learnerAnswer.trim()) return false;

    const previousPendingCount = targetAttempt.pendingReviewCount;
    const reviewedAt = new Date().toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    const nextReviews = {
      ...(targetAttempt.shortAnswerReviews ?? {}),
      [questionId]: { score: Math.round(score), feedback: feedback.trim(), reviewedAt },
    };
    const answerableShortQuestionIds = currentQuiz.questions
      .filter((question) => question.type === 'Short answer')
      .filter((question) => typeof targetAttempt.answers[question.id] === 'string' && (targetAttempt.answers[question.id] as string).trim());
    const nextPendingCount = answerableShortQuestionIds
      .filter((idQuestion) => !nextReviews[idQuestion.id]).length;
    const shortAnswerPoints = answerableShortQuestionIds.reduce(
      (total, idQuestion) => total + (nextReviews[idQuestion.id]?.score ?? 0) / 100,
      0,
    );
    const finalScore = nextPendingCount === 0 && currentQuiz.questions.length > 0
      ? Math.round(((targetAttempt.correctCount + shortAnswerPoints) / currentQuiz.questions.length) * 100)
      : undefined;

    set((state) => ({
      quizzes: state.quizzes.map((item) => item.id !== quizId ? item : {
        ...item,
        attempts: (item.attempts ?? []).map((attempt) => attempt.id !== attemptId ? attempt : {
          ...attempt,
          shortAnswerReviews: nextReviews,
          pendingReviewCount: nextPendingCount,
          finalScore,
          reviewedAt: nextPendingCount === 0 ? reviewedAt : undefined,
        }),
      }),
    }));

    if (previousPendingCount > 0 && nextPendingCount === 0) {
      useNotificationStore.getState().addNotification({
        role: 'student',
        category: 'Feedback',
        title: 'Quiz feedback is available',
        message: `Your short-answer responses for ${currentQuiz.title} have been reviewed. Open the quiz to see your score and feedback.`,
        href: `/student/quizzes/${quizId}`,
      });
    }
    return true;
  },
  updateAiDraft: (draftId, updates) => set((state) => ({
    aiDrafts: state.aiDrafts.map((draft) => draft.id === draftId ? { ...draft, ...updates, updatedLabel: 'Edited by instructor · Local demo' } : draft),
  })),
  approveAiDraft: (draftId) => {
    const draft = useInstructorOperationsStore.getState().aiDrafts.find((item) => item.id === draftId);
    if (!draft) return;
    set((state) => ({
      aiDrafts: state.aiDrafts.map((item) => item.id === draftId ? { ...item, status: 'Approved in demo' } : item),
      quizzes: [{ ...draft, status: 'Approved in demo', updatedLabel: 'Approved in demo', attempts: [] }, ...state.quizzes],
    }));
    notifyEnrolledStudents(draft.courseId, 'Assignment', 'New quiz available', `${draft.title} was approved for ${draft.courseTitle}.`, '/student/assignments');
  },
  rejectAiDraft: (draftId) => set((state) => ({
    aiDrafts: state.aiDrafts.map((draft) => draft.id === draftId ? { ...draft, status: 'Rejected', updatedLabel: 'Rejected in demo' } : draft),
  })),
  addAnnouncement: (announcement) => {
    set((state) => ({ announcements: [{ ...announcement, id: createId('announcement'), createdLabel: 'Just now · Local demo' }, ...state.announcements] }));
    notifyEnrolledStudents(announcement.courseId, 'Announcement', announcement.title, announcement.message, `/student/courses/${announcement.courseId}/learn?tab=announcements`);
  },
}));

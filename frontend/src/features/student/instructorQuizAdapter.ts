import type { DemoQuiz, DemoQuizQuestion } from '../../fixtures/assessmentData';
import type { InstructorQuiz } from '../../store/useInstructorOperationsStore';

export const CURRENT_DEMO_STUDENT = 'Current demo learner';

export function instructorQuizToDemoQuiz(
  quiz: InstructorQuiz,
  learnerName = CURRENT_DEMO_STUDENT,
): DemoQuiz {
  const learnerAttempts = (quiz.attempts ?? []).filter((attempt) => attempt.studentName === learnerName);
  const latestAttempt = learnerAttempts[learnerAttempts.length - 1];

  const questions: DemoQuizQuestion[] = quiz.questions.map((question) => {
    if (question.type === 'Short answer') {
      return {
        id: question.id,
        type: 'short-answer',
        prompt: question.text,
        placeholder: 'Write your answer…',
      };
    }

    if (question.type === 'Multi-select') {
      return {
        id: question.id,
        type: 'multiple',
        prompt: question.text,
        options: question.options,
        correctAnswer: question.correctAnswer.split(',').map((answer) => answer.trim()).filter(Boolean),
      };
    }

    return {
      id: question.id,
      type: 'single',
      prompt: question.text,
      options: question.options,
      correctAnswer: question.correctAnswer,
    };
  });

  return {
    id: quiz.id,
    title: quiz.title,
    courseId: quiz.courseId,
    courseTitle: quiz.courseTitle,
    moduleTitle: 'Instructor-created quiz',
    dueDate: 'Available now',
    dueLabel: 'Available now',
    timeLimitMinutes: quiz.timeLimitMinutes ?? 15,
    attemptsAllowed: quiz.attemptsAllowed ?? 1,
    passingScore: quiz.passingScore ?? 70,
    status: latestAttempt ? 'Completed' : 'Not started',
    previousScore: latestAttempt ? `${latestAttempt.finalScore ?? latestAttempt.objectiveScore}%` : undefined,
    questions,
  };
}

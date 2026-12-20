import type { DemoCourse } from '../../types';
import type { InstructorQuiz } from '../../store/useInstructorOperationsStore';
import { CURRENT_DEMO_STUDENT } from './instructorQuizAdapter.ts';

export interface QuizPerformanceRecommendation {
  course: DemoCourse;
  sourceCourseTitle: string;
  quizAverage: number;
  completedQuizCount: number;
  kind: 'review' | 'next-step' | 'continue';
  reason: string;
  actionTo: string;
}

// These are deliberate, small Phase 1 learning paths between the courses in the sample catalogue.
// Unavailable paid-tier courses are never recommended as an actionable next step.
const nextStepCourseIds: Record<string, string> = {
  'python-data-literacy': 'ai-machine-learning-basics',
  'javascript-foundations': 'node-express-backend',
  'react-application-design': 'node-express-backend',
};

function getLatestCompletedAttempt(quiz: InstructorQuiz) {
  const completedAttempts = (quiz.attempts ?? []).filter((attempt) =>
    attempt.studentName === CURRENT_DEMO_STUDENT
    && attempt.pendingReviewCount === 0
    && typeof attempt.finalScore === 'number'
    && Number.isFinite(attempt.finalScore),
  );

  return completedAttempts[completedAttempts.length - 1];
}

export function buildQuizPerformanceRecommendations({
  quizzes,
  courses,
  enrolledCourseIds,
}: {
  quizzes: InstructorQuiz[];
  courses: DemoCourse[];
  enrolledCourseIds: Set<string>;
}): QuizPerformanceRecommendation[] {
  const completedResults = quizzes.flatMap((quiz) => {
    const attempt = getLatestCompletedAttempt(quiz);
    if (!attempt) return [];

    return [{
      courseId: quiz.courseId,
      score: Math.max(0, Math.min(100, Math.round(attempt.finalScore as number))),
    }];
  });

  const resultsByCourse = new Map<string, number[]>();
  completedResults.forEach((result) => {
    const currentScores = resultsByCourse.get(result.courseId) ?? [];
    currentScores.push(result.score);
    resultsByCourse.set(result.courseId, currentScores);
  });

  const recommendations: QuizPerformanceRecommendation[] = [];
  const usedRecommendationCourseIds = new Set<string>();

  resultsByCourse.forEach((scores, sourceCourseId) => {
    const sourceCourse = courses.find((course) => course.id === sourceCourseId);
    if (!sourceCourse || scores.length === 0) return;

    const quizAverage = Math.round(scores.reduce((total, score) => total + score, 0) / scores.length);
    const needsReview = quizAverage < 70;
    const nextStepId = nextStepCourseIds[sourceCourseId];
    const nextStepCourse = !needsReview && nextStepId && !enrolledCourseIds.has(nextStepId)
      ? courses.find((course) => course.id === nextStepId && course.pricingTier === 'Free demo')
      : undefined;
    const recommendedCourse = nextStepCourse ?? sourceCourse;

    if (usedRecommendationCourseIds.has(recommendedCourse.id)) return;
    usedRecommendationCourseIds.add(recommendedCourse.id);

    const kind: QuizPerformanceRecommendation['kind'] = needsReview ? 'review' : nextStepCourse ? 'next-step' : 'continue';
    const quizCountLabel = scores.length === 1 ? '1 completed quiz' : `${scores.length} completed quizzes`;
    const reason = needsReview
      ? `Your average score is ${quizAverage}% across ${quizCountLabel} in ${sourceCourse.title}. Revisit the core lessons and practise again before moving ahead.`
      : nextStepCourse
        ? `You averaged ${quizAverage}% across ${quizCountLabel} in ${sourceCourse.title}. Build on that progress with this related course.`
        : `You averaged ${quizAverage}% across ${quizCountLabel} in ${sourceCourse.title}. Keep consolidating your skills with the course lessons and practice activities.`;

    recommendations.push({
      course: recommendedCourse,
      sourceCourseTitle: sourceCourse.title,
      quizAverage,
      completedQuizCount: scores.length,
      kind,
      reason,
      actionTo: nextStepCourse
        ? `/courses/${nextStepCourse.id}`
        : `/student/courses/${sourceCourse.id}/learn`,
    });
  });

  return recommendations
    .sort((left, right) => left.quizAverage - right.quizAverage)
    .slice(0, 2);
}

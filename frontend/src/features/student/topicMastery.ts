import type { InstructorQuiz } from '../../store/useInstructorOperationsStore';
import type { StudentEnrollment } from '../../store/useStudentCourseStore';
import type { AiTutorMode } from '../../fixtures/aiTutorData';

export interface TopicMasteryLesson {
  id?: string;
  title?: string;
  duration?: string;
}

export interface TopicMasteryModule {
  id: string;
  title: string;
  lessons: TopicMasteryLesson[];
}

export interface TopicMasteryMetric {
  id: string;
  title: string;
  completedLessons: number;
  totalLessons: number;
  lessonProgress: number;
  earnedAnswerUnits: number;
  gradedAnswerCount: number;
  assessedAttemptCount: number;
  masteryScore: number | null;
  suggestedMode: AiTutorMode | null;
}

export interface TopicMasterySummary {
  topics: TopicMasteryMetric[];
  gradedAnswerCount: number;
  assessedAttemptCount: number;
  weakestTopic: TopicMasteryMetric | null;
}

function getCompletedLessonKeys(modules: TopicMasteryModule[], enrollment?: StudentEnrollment): Set<string> {
  const savedKeys = enrollment?.completedLessonKeys ?? [];
  if (savedKeys.length > 0) return new Set(savedKeys);

  // Match the Course Player's one-time seeding of legacy sample progress.
  const totalLessons = modules.reduce((total, module) => total + module.lessons.length, 0);
  const initialCount = Math.floor((Math.max(0, Math.min(100, enrollment?.progress ?? 0)) / 100) * totalLessons);
  const seededKeys = new Set<string>();
  let completedCount = 0;

  modules.forEach((module, moduleIndex) => {
    module.lessons.forEach((_, lessonIndex) => {
      if (completedCount < initialCount) {
        seededKeys.add(`${moduleIndex}-${lessonIndex}`);
        completedCount += 1;
      }
    });
  });

  return seededKeys;
}

function getModuleGradedEvidence(
  quizzes: InstructorQuiz[],
  courseId: string,
  moduleId: string,
  studentName: string,
) {
  let earnedAnswerUnits = 0;
  let gradedAnswerCount = 0;
  let assessedAttemptCount = 0;

  for (const quiz of quizzes) {
    if (quiz.courseId !== courseId || quiz.moduleId !== moduleId) continue;

    for (const attempt of quiz.attempts ?? []) {
      if (attempt.studentName !== studentName || !attempt.submittedAt?.trim()) continue;

      let attemptGradedAnswerCount = 0;
      const correct = attempt.correctCount;
      const total = attempt.objectiveQuestionCount;
      if (Number.isInteger(correct) && Number.isInteger(total) && total > 0 && correct >= 0 && correct <= total) {
        // Submitted MCQ and multi-select answers are auto-graded immediately.
        earnedAnswerUnits += correct;
        gradedAnswerCount += total;
        attemptGradedAnswerCount += total;
      }

      // A short answer contributes only after an Instructor has reviewed it.
      // Its 0–100 percentage is converted to a fractional earned-answer unit.
      for (const question of quiz.questions ?? []) {
        if (question.type !== 'Short answer') continue;
        const learnerAnswer = attempt.answers?.[question.id];
        const review = attempt.shortAnswerReviews?.[question.id];
        if (typeof learnerAnswer !== 'string' || !learnerAnswer.trim() || !review) continue;
        if (!Number.isFinite(review.score) || review.score < 0 || review.score > 100) continue;
        if (typeof review.reviewedAt !== 'string' || !review.reviewedAt.trim()) continue;
        earnedAnswerUnits += review.score / 100;
        gradedAnswerCount += 1;
        attemptGradedAnswerCount += 1;
      }

      if (attemptGradedAnswerCount > 0) assessedAttemptCount += 1;
    }
  }

  return { earnedAnswerUnits, gradedAnswerCount, assessedAttemptCount };
}

function getSuggestedMode(score: number): AiTutorMode {
  if (score >= 80) return 'Advanced';
  if (score >= 60) return 'Intermediate';
  return 'Beginner';
}

export function buildTopicMasterySummary({
  courseId,
  studentName,
  modules,
  enrollment,
  quizzes,
}: {
  courseId: string;
  studentName: string;
  modules: TopicMasteryModule[];
  enrollment?: StudentEnrollment;
  quizzes: InstructorQuiz[];
}): TopicMasterySummary {
  const completedLessonKeys = getCompletedLessonKeys(modules, enrollment);

  const topics = modules.map((module, moduleIndex): TopicMasteryMetric => {
    const totalLessons = module.lessons.length;
    const completedLessons = module.lessons.filter((_, lessonIndex) =>
      completedLessonKeys.has(`${moduleIndex}-${lessonIndex}`),
    ).length;
    const lessonProgress = totalLessons ? Math.round((completedLessons / totalLessons) * 100) : 0;
    const evidence = getModuleGradedEvidence(quizzes, courseId, module.id, studentName);
    const masteryScore = evidence.gradedAnswerCount > 0
      ? Math.round((evidence.earnedAnswerUnits / evidence.gradedAnswerCount) * 100)
      : null;

    return {
      id: module.id,
      title: module.title,
      completedLessons,
      totalLessons,
      lessonProgress,
      ...evidence,
      masteryScore,
      suggestedMode: masteryScore === null ? null : getSuggestedMode(masteryScore),
    };
  });

  const assessedTopics = topics.filter((topic) => topic.masteryScore !== null);
  const weakestTopic = assessedTopics.length
    ? assessedTopics.reduce((weakest, topic) => (topic.masteryScore as number) < (weakest.masteryScore as number) ? topic : weakest)
    : null;

  return {
    topics,
    gradedAnswerCount: topics.reduce((total, topic) => total + topic.gradedAnswerCount, 0),
    assessedAttemptCount: topics.reduce((total, topic) => total + topic.assessedAttemptCount, 0),
    weakestTopic,
  };
}

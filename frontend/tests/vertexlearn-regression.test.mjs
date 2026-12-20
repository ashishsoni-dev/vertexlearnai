
import test from 'node:test';
import assert from 'node:assert/strict';

import { useInstructorCourseStore } from '../src/store/useInstructorCourseStore.ts';
import { useNotificationStore } from '../src/store/useNotificationStore.ts';
import { mockApi } from '../src/services/mock/mockApi.ts';
import { mockQueryKeys } from '../src/services/mock/mockQueries.ts';
import { buildQuizPerformanceRecommendations } from '../src/features/student/quizPerformanceRecommendations.ts';
import { buildTopicMasterySummary } from '../src/features/student/topicMastery.ts';
import { buildSampleCertificatePdf } from '../src/features/student/certificatePdf.ts';
import { useStudentLearningStore } from '../src/store/useStudentLearningStore.ts';
import { useStudentCourseStore } from '../src/store/useStudentCourseStore.ts';
import { useInstructorOperationsStore } from '../src/store/useInstructorOperationsStore.ts';
import { CURRENT_DEMO_STUDENT } from '../src/features/student/instructorQuizAdapter.ts';

test('Admin approval updates the same course record consumed by the public catalogue', async () => {
    const courseId = 'approval-react-ts';
    const original = useInstructorCourseStore.getState().courses.find((course) => course.id === courseId);
    assert.ok(original);
    assert.equal(original.approvalStatus, 'Pending');

    try {
        const beforeApproval = await mockApi.getCourse(courseId);
        assert.equal(beforeApproval, null);

        useInstructorCourseStore.getState().reviewSubmittedCourse(courseId, 'Approved', '');
        const approvedCourse = await mockApi.getCourse(courseId);
        assert.ok(approvedCourse);
        assert.equal(approvedCourse.instructor, original.instructorName);

        const approvalNotification = useNotificationStore.getState().items.find((item) => (
            item.role === 'instructor' && item.category === 'Course review' && item.message.includes(original.title)
        ));
        assert.ok(approvalNotification);

        useInstructorCourseStore.getState().reviewSubmittedCourse(courseId, 'Rejected', 'Regression test rejection');
        assert.equal(await mockApi.getCourse(courseId), null);
    } finally {
        useInstructorCourseStore.setState((state) => ({
            courses: state.courses.map((course) => course.id === courseId ? original : course),
        }));
    }
});

test('course query keys use one shared course namespace', () => {
    assert.deepEqual(mockQueryKeys.courses.all, ['mock', 'courses']);
    assert.deepEqual(mockQueryKeys.courses.catalog(), ['mock', 'courses', 'catalog']);
    assert.deepEqual(
        mockQueryKeys.courses.detail('approval-react-ts'),
        ['mock', 'courses', 'detail', 'approval-react-ts'],
    );
});

const demoStudent = 'Current demo learner';

function course(id, title = id, pricingTier = 'Free demo') {
    return {
        id,
        title,
        category: 'Testing',
        difficulty: 'Beginner',
        description: `${title} description`,
        progress: 0,
        lessons: 4,
        duration: '1h 00m',
        instructor: 'Test Instructor',
        pricingTier,
    };
}

function quiz(courseId, score, options = {}) {
    const {
        studentName = demoStudent,
        pendingReviewCount = 0,
        finalScore = score,
    } = options;

    return {
        id: `quiz-${courseId}`,
        title: `Quiz for ${courseId}`,
        courseId,
        courseTitle: courseId,
        questions: [],
        source: 'Manual',
        status: 'Approved in demo',
        updatedLabel: 'Test fixture',
        attempts: [{
            id: `attempt-${courseId}`,
            studentName,
            submittedAt: 'Nov 16, 2026',
            objectiveScore: score ?? 0,
            correctCount: 0,
            objectiveQuestionCount: 1,
            pendingReviewCount,
            answers: {},
            finalScore,
        }],
    };
}

test('recommendations suggest review below 70 percent', () => {
    const results = buildQuizPerformanceRecommendations({
        quizzes: [quiz('python-data-literacy', 69)],
        courses: [
            course('python-data-literacy', 'Python for Data Literacy'),
            course('ai-machine-learning-basics'),
        ],
        enrolledCourseIds: new Set(),
    });

    assert.equal(results.length, 1);
    assert.equal(results[0].kind, 'review');
    assert.equal(results[0].quizAverage, 69);
    assert.equal(results[0].course.id, 'python-data-literacy');
});

test('recommendations suggest an available next course at 70 percent or higher', () => {
    const results = buildQuizPerformanceRecommendations({
        quizzes: [quiz('python-data-literacy', 70)],
        courses: [
            course('python-data-literacy', 'Python for Data Literacy'),
            course('ai-machine-learning-basics', 'AI & Machine Learning Basics'),
        ],
        enrolledCourseIds: new Set(),
    });

    assert.equal(results[0].kind, 'next-step');
    assert.equal(results[0].course.id, 'ai-machine-learning-basics');
});

test('recommendations ignore pending reviews and other learners', () => {
    const results = buildQuizPerformanceRecommendations({
        quizzes: [
            quiz('python-data-literacy', 95, { pendingReviewCount: 1 }),
            quiz('python-data-literacy', 95, { studentName: 'Another learner' }),
        ],
        courses: [course('python-data-literacy')],
        enrolledCourseIds: new Set(),
    });

    assert.deepEqual(results, []);
});

test('recommendations do not suggest a next course already enrolled', () => {
    const results = buildQuizPerformanceRecommendations({
        quizzes: [quiz('python-data-literacy', 88)],
        courses: [
            course('python-data-literacy'),
            course('ai-machine-learning-basics'),
        ],
        enrolledCourseIds: new Set(['ai-machine-learning-basics']),
    });

    assert.equal(results[0].kind, 'continue');
    assert.equal(results[0].course.id, 'python-data-literacy');
});

test('topic mastery uses cumulative objective and instructor-reviewed short-answer evidence for the linked module only', () => {
    const summary = buildTopicMasterySummary({
        courseId: 'javascript-foundations',
        studentName: demoStudent,
        modules: [
            { id: 'module-arrays', title: 'Arrays', lessons: [{ id: 'a1' }, { id: 'a2' }] },
            { id: 'module-functions', title: 'Functions', lessons: [{ id: 'f1' }, { id: 'f2' }] },
        ],
        enrollment: {
            courseId: 'javascript-foundations',
            progress: 0,
            enrolledAt: 'Nov 1, 2026',
            completedLessonKeys: ['0-0'],
        },
        quizzes: [
            {
                ...quiz('javascript-foundations', 80),
                id: 'arrays-quiz-1',
                moduleId: 'module-arrays',
                questions: [
                    { id: 'arrays-short', type: 'Short answer', text: 'Explain arrays.', options: [], correctAnswer: '' },
                    { id: 'arrays-pending', type: 'Short answer', text: 'Explain indexing.', options: [], correctAnswer: '' },
                ],
                attempts: [{
                    id: 'arrays-attempt-1', studentName: demoStudent, submittedAt: 'Nov 12, 2026',
                    objectiveScore: 75, correctCount: 3, objectiveQuestionCount: 4,
                    pendingReviewCount: 1, answers: { 'arrays-short': 'A reviewed answer', 'arrays-pending': 'Still waiting' },
                    shortAnswerReviews: { 'arrays-short': { score: 80, feedback: 'Good', reviewedAt: 'Nov 13, 2026' } },
                }],
            },
            {
                ...quiz('javascript-foundations', 50),
                id: 'arrays-quiz-2',
                moduleId: 'module-arrays',
                attempts: [{
                    id: 'arrays-attempt-2', studentName: demoStudent, submittedAt: 'Nov 14, 2026',
                    objectiveScore: 50, correctCount: 1, objectiveQuestionCount: 2,
                    pendingReviewCount: 0, answers: {},
                }],
            },
            {
                ...quiz('javascript-foundations', 50),
                id: 'functions-quiz',
                moduleId: 'module-functions',
                attempts: [{
                    id: 'functions-attempt', studentName: demoStudent, submittedAt: 'Nov 15, 2026',
                    objectiveScore: 50, correctCount: 1, objectiveQuestionCount: 2,
                    pendingReviewCount: 0, answers: {},
                }],
            },
            {
                ...quiz('another-course', 100),
                id: 'other-course-quiz',
                moduleId: 'module-arrays',
            },
        ],
    });

    assert.equal(summary.gradedAnswerCount, 9);
    assert.equal(summary.assessedAttemptCount, 3);
    assert.equal(summary.topics[0].lessonProgress, 50);
    assert.equal(summary.topics[0].earnedAnswerUnits, 4.8);
    assert.equal(summary.topics[0].gradedAnswerCount, 7);
    assert.equal(summary.topics[0].masteryScore, 69);
    assert.equal(summary.topics[0].suggestedMode, 'Intermediate');
    assert.equal(summary.topics[1].masteryScore, 50);
    assert.equal(summary.weakestTopic.title, 'Functions');
    assert.equal(summary.weakestTopic.suggestedMode, 'Beginner');
});

test('topic mastery stays not assessed without submitted and graded answer evidence', () => {
    const summary = buildTopicMasterySummary({
        courseId: 'javascript-foundations',
        studentName: demoStudent,
        modules: [{ id: 'module-basics', title: 'Basics', lessons: [{ id: 'one' }] }],
        enrollment: {
            courseId: 'javascript-foundations',
            progress: 100,
            enrolledAt: 'Nov 1, 2026',
            completedLessonKeys: ['0-0'],
        },
        quizzes: [{
            ...quiz('javascript-foundations', 100),
            moduleId: 'module-basics',
            questions: [{ id: 'pending-short', type: 'Short answer', text: 'Explain.', options: [], correctAnswer: '' }],
            attempts: [
                {
                    id: 'incomplete-attempt', studentName: demoStudent, submittedAt: '',
                    objectiveScore: 100, correctCount: 2, objectiveQuestionCount: 2,
                    pendingReviewCount: 0, answers: {},
                },
                {
                    id: 'short-answer-only-attempt', studentName: demoStudent, submittedAt: 'Nov 15, 2026',
                    objectiveScore: 0, correctCount: 0, objectiveQuestionCount: 0,
                    pendingReviewCount: 1, answers: { 'pending-short': 'Not graded' },
                    shortAnswerReviews: {},
                },
            ],
        }],
    });

    assert.equal(summary.gradedAnswerCount, 0);
    assert.equal(summary.assessedAttemptCount, 0);
    assert.equal(summary.topics[0].masteryScore, null);
    assert.equal(summary.topics[0].suggestedMode, null);
    assert.equal(summary.weakestTopic, null);
});

test('sample certificate PDF includes expected structure and demo disclaimers', () => {
    const pdf = buildSampleCertificatePdf(
        'JavaScript Foundations',
        'Test Learner',
        new Date('2026-11-16T12:00:00.000Z'),
    );

    assert.ok(pdf.startsWith('%PDF-1.4'));
    assert.ok(pdf.includes('DEMO COPY'));
    assert.ok(pdf.includes('JavaScript Foundations'));
    assert.ok(pdf.includes('Test Learner'));
    assert.ok(pdf.includes('NOT AN OFFICIAL CREDENTIAL'));
    assert.ok(pdf.includes('startxref'));
});

test('playback position is stored per course and invalid seconds are normalized', () => {
    const store = useStudentLearningStore.getState();
    store.savePlaybackPosition('regression-course', 'lesson-2', 137);

    assert.deepEqual(
        useStudentLearningStore.getState().playbackPositions['regression-course'].lessonKey,
        'lesson-2',
    );
    assert.equal(
        useStudentLearningStore.getState().playbackPositions['regression-course'].seconds,
        137,
    );

    useStudentLearningStore.getState().savePlaybackPosition(
        'regression-course',
        'lesson-3',
        -10,
    );
    assert.equal(
        useStudentLearningStore.getState().playbackPositions['regression-course'].seconds,
        0,
    );
});

test('study plan completion survives regenerating the same course plan', () => {
    const plan = {
        courseId: 'regression-course',
        courseTitle: 'Regression Course',
        moduleTitle: 'Core Concepts',
        tasks: [
            { id: 'read', title: 'Review notes', durationMinutes: 10, completed: false },
            { id: 'practice', title: 'Complete practice', durationMinutes: 20, completed: false },
        ],
    };

    useStudentLearningStore.getState().saveStudyPlan(plan);
    useStudentLearningStore.getState().toggleStudyPlanTask('regression-course', 'read');
    useStudentLearningStore.getState().saveStudyPlan(plan);

    const savedTasks = useStudentLearningStore.getState().studyPlans['regression-course'].tasks;
    assert.equal(savedTasks.find((task) => task.id === 'read').completed, true);
    assert.equal(savedTasks.find((task) => task.id === 'practice').completed, false);
});

test('flashcard mastery is unique and can be removed', () => {
    const store = useStudentLearningStore.getState();
    store.markFlashcardMastered('regression-card');
    useStudentLearningStore.getState().markFlashcardMastered('regression-card');

    assert.equal(
        useStudentLearningStore.getState().masteredFlashcardIds.filter(
            (id) => id === 'regression-card',
        ).length,
        1,
    );

    useStudentLearningStore.getState().unmarkFlashcardMastered('regression-card');
    assert.equal(
        useStudentLearningStore.getState().masteredFlashcardIds.includes('regression-card'),
        false,
    );
});

test('enrollment progress is bounded and completed lesson keys are not duplicated', () => {
    const enrollments = useStudentCourseStore.getState().enrollments;
    const target = enrollments[0];

    useStudentCourseStore.getState().updateCourseProgress(
        target.courseId,
        140,
        ['regression-lesson', 'regression-lesson'],
    );

    const updated = useStudentCourseStore.getState().enrollments.find(
        (item) => item.courseId === target.courseId,
    );

    assert.equal(updated.progress, 100);
    assert.equal(
        updated.completedLessonKeys.filter((key) => key === 'regression-lesson').length,
        1,
    );
});

test('short-answer review finalizes the quiz score and notifies the learner', () => {
    const operations = useInstructorOperationsStore.getState();
    const title = 'Automated regression short-answer quiz';

    operations.addQuiz({
        title,
        courseId: 'javascript-foundations',
        courseTitle: 'JavaScript Foundations',
        questions: [
            {
                id: 'objective-1',
                text: 'Which keyword declares a constant?',
                type: 'MCQ',
                options: ['const', 'let'],
                correctAnswer: 'const',
            },
            {
                id: 'written-1',
                text: 'Explain event bubbling.',
                type: 'Short answer',
                options: [],
                correctAnswer: '',
            },
            {
                id: 'written-2',
                text: 'What is event delegation?',
                type: 'Short answer',
                options: [],
                correctAnswer: '',
            },
        ],
        source: 'Manual',
        status: 'Draft',
    });

    const createdQuiz = useInstructorOperationsStore.getState().quizzes.find(
        (quiz) => quiz.title === title,
    );
    assert.ok(createdQuiz);

    useInstructorOperationsStore.getState().publishQuiz(createdQuiz.id);
    useInstructorOperationsStore.getState().recordQuizAttempt(createdQuiz.id, {
        studentName: CURRENT_DEMO_STUDENT,
        submittedAt: 'Nov 16, 2026',
        objectiveScore: 100,
        correctCount: 1,
        objectiveQuestionCount: 1,
        pendingReviewCount: 2,
        answers: {
            'written-1': 'The event bubbles from the target toward its ancestors.',
            'written-2': 'A parent handles events from its child elements.',
        },
    });

    const submitted = useInstructorOperationsStore.getState().quizzes.find(
        (quiz) => quiz.id === createdQuiz.id,
    ).attempts[0];

    assert.equal(submitted.finalScore, undefined);
    assert.equal(submitted.pendingReviewCount, 2);

    const accepted = useInstructorOperationsStore.getState().gradeQuizShortAnswer(
        createdQuiz.id,
        submitted.id,
        'written-1',
        80,
        'Clear explanation of event propagation.',
    );

    assert.equal(accepted, true);

    const partiallyReviewed = useInstructorOperationsStore.getState().quizzes.find(
        (quiz) => quiz.id === createdQuiz.id,
    ).attempts[0];

    assert.equal(partiallyReviewed.pendingReviewCount, 1);
    assert.equal(partiallyReviewed.finalScore, undefined);

    assert.equal(
        useNotificationStore.getState().items.some(
            (item) => item.role === 'student'
                && item.title === 'Quiz feedback is available'
                && item.href === `/student/quizzes/${createdQuiz.id}`,
        ),
        false,
    );

    const secondAccepted = useInstructorOperationsStore.getState().gradeQuizShortAnswer(
        createdQuiz.id,
        submitted.id,
        'written-2',
        60,
        'Partially correct; revisit event delegation.',
    );

    assert.equal(secondAccepted, true);

    const reviewed = useInstructorOperationsStore.getState().quizzes.find(
        (quiz) => quiz.id === createdQuiz.id,
    ).attempts[0];

    assert.equal(reviewed.pendingReviewCount, 0);
    assert.equal(reviewed.finalScore, 80);
    assert.equal(reviewed.shortAnswerReviews['written-1'].score, 80);
    assert.equal(
        reviewed.shortAnswerReviews['written-1'].feedback,
        'Clear explanation of event propagation.',
    );
    assert.equal(reviewed.shortAnswerReviews['written-2'].score, 60);

    const learnerNotification = useNotificationStore.getState().items.find(
        (item) => item.role === 'student'
            && item.title === 'Quiz feedback is available'
            && item.href === `/student/quizzes/${createdQuiz.id}`,
    );

    assert.ok(learnerNotification);

    useInstructorOperationsStore.setState((state) => ({
        quizzes: state.quizzes.filter((quiz) => quiz.id !== createdQuiz.id),
    }));
});

test('assignment submissions reject late and duplicate attempts and notify the instructor once', () => {
    const operations = useInstructorOperationsStore.getState();
    const futureTitle = 'Regression assignment future deadline';
    const pastTitle = 'Regression assignment expired';

    operations.addAssignment({
        title: futureTitle,
        courseId: 'javascript-foundations',
        courseTitle: 'JavaScript Foundations',
        instructions: 'Complete the test task.',
        rubric: 'Accuracy',
        dueDate: '2099-12-31',
        status: 'Open',
    });

    operations.addAssignment({
        title: pastTitle,
        courseId: 'javascript-foundations',
        courseTitle: 'JavaScript Foundations',
        instructions: 'This task is expired.',
        rubric: 'Accuracy',
        dueDate: '2020-01-01',
        status: 'Open',
    });

    const currentState = useInstructorOperationsStore.getState();
    const futureAssignment = currentState.assignments.find(
        (item) => item.title === futureTitle,
    );
    const pastAssignment = currentState.assignments.find(
        (item) => item.title === pastTitle,
    );

    assert.ok(futureAssignment);
    assert.ok(pastAssignment);

    const submission = {
        studentName: CURRENT_DEMO_STUDENT,
        submittedAt: 'Nov 16, 2026',
        fileName: 'regression-work.zip',
    };

    assert.equal(
        useInstructorOperationsStore.getState().submitAssignment(
            futureAssignment.id,
            submission,
        ),
        true,
    );

    assert.equal(
        useInstructorOperationsStore.getState().submitAssignment(
            futureAssignment.id,
            submission,
        ),
        false,
    );

    assert.equal(
        useInstructorOperationsStore.getState().submitAssignment(
            pastAssignment.id,
            submission,
        ),
        false,
    );

    const savedFuture = useInstructorOperationsStore.getState().assignments.find(
        (item) => item.id === futureAssignment.id,
    );

    assert.equal(savedFuture.submissions.length, 1);

    assert.ok(
        useNotificationStore.getState().items.some(
            (item) => item.role === 'instructor'
                && item.title === 'New assignment submission'
                && item.message.includes(futureTitle),
        ),
    );

    useInstructorOperationsStore.setState((state) => ({
        assignments: state.assignments.filter(
            (item) => item.id !== futureAssignment.id && item.id !== pastAssignment.id,
        ),
    }));
});

test('short-answer review rejects scores outside the valid range', () => {
    assert.equal(
        useInstructorOperationsStore.getState().gradeQuizShortAnswer(
            'missing-quiz',
            'missing-attempt',
            'missing-question',
            120,
            'Invalid',
        ),
        false,
    );
});

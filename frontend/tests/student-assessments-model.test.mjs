import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuizSubmission,
  formatAssessmentDueLabel,
  getAssignmentSubmissionLabel,
  getLatestQuizAttemptByQuiz,
  getQuizAttemptLabel,
  isAssignmentComplete,
  isQuizAttemptComplete,
  isQuizQuestionAnswered,
} from '../src/features/student/studentAssessmentsModel.ts';

const questions = [
  {
    id: 'question-mcq', question_type: 'mcq', points: 2, order_index: 0,
    options: [{ id: 'option-a', option_text: 'A', order_index: 0 }, { id: 'option-b', option_text: 'B', order_index: 1 }],
  },
  {
    id: 'question-multiple', question_type: 'multi_select', points: 3, order_index: 1,
    options: [{ id: 'option-c', option_text: 'C', order_index: 0 }, { id: 'option-d', option_text: 'D', order_index: 1 }],
  },
  { id: 'question-short', question_type: 'short_answer', points: 4, order_index: 2, options: [] },
];

test('quiz submission maps option IDs and trimmed written answers to the Express contract', () => {
  assert.deepEqual(buildQuizSubmission(questions, {
    'question-mcq': { selectedOptionIds: ['option-b'], textAnswer: '' },
    'question-multiple': { selectedOptionIds: ['option-c', 'option-d', 'option-c'], textAnswer: '' },
    'question-short': { selectedOptionIds: [], textAnswer: '  Explain the result.  ' },
  }), {
    answers: [
      { question_id: 'question-mcq', selected_option_ids: ['option-b'] },
      { question_id: 'question-multiple', selected_option_ids: ['option-c', 'option-d'] },
      { question_id: 'question-short', selected_option_ids: [], text_answer: 'Explain the result.' },
    ],
  });
});

test('quiz submission discards option IDs that do not belong to the question', () => {
  assert.deepEqual(buildQuizSubmission(questions, {
    'question-mcq': { selectedOptionIds: ['option-b', 'not-an-option'], textAnswer: '' },
  }), {
    answers: [{ question_id: 'question-mcq', selected_option_ids: ['option-b'] }],
  });
});

test('quiz submission omits unanswered and empty responses', () => {
  assert.deepEqual(buildQuizSubmission(questions, {
    'question-mcq': { selectedOptionIds: [], textAnswer: '' },
    'question-short': { selectedOptionIds: [], textAnswer: '   ' },
  }), { answers: [] });
});

test('question answered state follows its server-defined question type', () => {
  assert.equal(isQuizQuestionAnswered(questions[0], { selectedOptionIds: ['option-a'], textAnswer: '' }), true);
  assert.equal(isQuizQuestionAnswered(questions[1], { selectedOptionIds: [], textAnswer: '' }), false);
  assert.equal(isQuizQuestionAnswered(questions[2], { selectedOptionIds: [], textAnswer: 'answer' }), true);
  assert.equal(isQuizQuestionAnswered(questions[2], { selectedOptionIds: [], textAnswer: '  ' }), false);
});

test('assignment state is derived only from the returned submission record', () => {
  assert.equal(getAssignmentSubmissionLabel(null), 'Available');
  assert.equal(getAssignmentSubmissionLabel({ status: 'submitted' }), 'Submitted · awaiting review');
  assert.equal(getAssignmentSubmissionLabel({ status: 'graded' }), 'Graded');
  assert.equal(isAssignmentComplete(null), false);
  assert.equal(isAssignmentComplete({ status: 'submitted' }), true);
});

test('quiz status and completion use backend attempt states', () => {
  assert.equal(getQuizAttemptLabel(undefined), 'Available');
  assert.equal(getQuizAttemptLabel('in_progress'), 'In progress');
  assert.equal(getQuizAttemptLabel('submitted'), 'Submitted · awaiting review');
  assert.equal(getQuizAttemptLabel('reviewed'), 'Reviewed');
  assert.equal(isQuizAttemptComplete('in_progress'), false);
  assert.equal(isQuizAttemptComplete('submitted'), true);
  assert.equal(isQuizAttemptComplete('reviewed'), true);
});

test('newest-first attempt results retain only the latest attempt per quiz', () => {
  const latest = getLatestQuizAttemptByQuiz([
    { id: 'new', quiz_id: 'quiz-a' },
    { id: 'other', quiz_id: 'quiz-b' },
    { id: 'old', quiz_id: 'quiz-a' },
  ]);
  assert.equal(latest.get('quiz-a')?.id, 'new');
  assert.equal(latest.get('quiz-b')?.id, 'other');
});

test('assessment due labels distinguish missing, past and future local calendar dates', () => {
  // Build ISO instants from local noon so these assertions remain valid
  // in the user's timezone instead of assuming UTC is the local calendar.
  const atLocalNoon = (year, monthIndex, day) => (
    new Date(year, monthIndex, day, 12, 0, 0, 0).toISOString()
  );
  const now = new Date(2026, 11, 3, 12, 0, 0, 0);
  assert.equal(formatAssessmentDueLabel(null, now), 'No due date specified');
  assert.equal(formatAssessmentDueLabel('not-a-date', now), 'Due date unavailable');
  assert.equal(formatAssessmentDueLabel(atLocalNoon(2026, 11, 2), now), 'Past due');
  assert.equal(formatAssessmentDueLabel(atLocalNoon(2026, 11, 3), now), 'Due today');
  assert.equal(formatAssessmentDueLabel(atLocalNoon(2026, 11, 4), now), 'Due tomorrow');
});

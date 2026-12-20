import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAssignmentRubric,
  formatInstructorOperationDate,
  getRubricDescription,
  sumInstructorQuizPoints,
  toAssignmentDueDate,
  toInstructorQuizQuestionInput,
  validateInstructorQuizQuestion,
  validateInstructorQuizTotal,
} from '../src/features/instructor/instructorOperationsModel.ts';

function question(overrides = {}) {
  return {
    id: 'q1',
    text: 'Which answer is correct?',
    type: 'mcq',
    points: 1,
    options: [
      { id: 'o1', text: 'First', isCorrect: true },
      { id: 'o2', text: 'Second', isCorrect: false },
    ],
    ...overrides,
  };
}

test('assignment due date converts a local datetime input to an ISO timestamp', () => {
  assert.equal(toAssignmentDueDate('2026-12-03T18:30'), new Date('2026-12-03T18:30').toISOString());
});

test('assignment due date is nullable when left blank or invalid', () => {
  assert.equal(toAssignmentDueDate(''), null);
  assert.equal(toAssignmentDueDate('not-a-date'), null);
});

test('assignment rubric accepts a JSON object without inventing a field schema', () => {
  assert.deepEqual(parseAssignmentRubric('{"criteria": ["correctness", "clarity"]}'), { rubric: { criteria: ['correctness', 'clarity'] }, error: null });
  assert.deepEqual(parseAssignmentRubric('{"criterion":"correctness"}'), { rubric: { criterion: 'correctness' }, error: null });
});

test('assignment rubric rejects invalid JSON, arrays and primitives', () => {
  assert.equal(parseAssignmentRubric('{bad').rubric, null);
  assert.match(parseAssignmentRubric('{bad').error, /valid JSON object/);
  assert.match(parseAssignmentRubric('[]').error, /JSON object/);
  assert.match(parseAssignmentRubric('null').error, /JSON object/);
  assert.match(parseAssignmentRubric('{}').error, /at least one/);
});

test('rubric display preserves the returned JSON object', () => {
  assert.equal(getRubricDescription({ criteria: ['correctness', 'clarity'] }), '{"criteria":["correctness","clarity"]}');
  assert.equal(getRubricDescription({}), 'No rubric fields recorded.');
});

test('operation dates format valid values and handle absent or invalid timestamps', () => {
  assert.notEqual(formatInstructorOperationDate('2026-12-03T12:00:00.000Z'), 'Date unavailable');
  assert.equal(formatInstructorOperationDate('invalid'), 'Date unavailable');
  assert.equal(formatInstructorOperationDate(null), 'Not specified');
});

test('multiple-choice requires exactly one correct option', () => {
  assert.equal(validateInstructorQuizQuestion(question()), null);
  assert.equal(validateInstructorQuizQuestion(question({ options: [{ id: '1', text: 'A', isCorrect: true }, { id: '2', text: 'B', isCorrect: false }, { id: '3', text: ' ', isCorrect: false }] })), null);
  assert.match(validateInstructorQuizQuestion(question({ options: [{ id: '1', text: 'A', isCorrect: false }, { id: '2', text: 'B', isCorrect: false }] })), /exactly one/);
  assert.match(validateInstructorQuizQuestion(question({ options: [{ id: '1', text: 'A', isCorrect: true }, { id: '2', text: 'B', isCorrect: true }] })), /exactly one/);
});

test('multi-select requires unique non-empty options and at least one correct answer', () => {
  assert.equal(validateInstructorQuizQuestion(question({ type: 'multi_select' })), null);
  assert.match(validateInstructorQuizQuestion(question({ type: 'multi_select', options: [{ id: '1', text: 'A', isCorrect: false }, { id: '2', text: 'B', isCorrect: false }] })), /at least one/);
  assert.match(validateInstructorQuizQuestion(question({ type: 'multi_select', options: [{ id: '1', text: 'A', isCorrect: true }, { id: '2', text: ' a ', isCorrect: false }] })), /unique/);
});

test('short-answer questions have no options and still require a valid point value', () => {
  assert.equal(validateInstructorQuizQuestion(question({ type: 'short_answer', options: [] })), null);
  assert.match(validateInstructorQuizQuestion(question({ type: 'short_answer' })), /cannot contain options/);
  assert.match(validateInstructorQuizQuestion(question({ type: 'short_answer', options: [], points: 0 })), /Points must/);
});

test('quiz request mapping trims question and option text and preserves correctness', () => {
  assert.deepEqual(toInstructorQuizQuestionInput(question({ text: '  Question? ', options: [
    { id: 'o1', text: ' First ', isCorrect: true },
    { id: 'o2', text: ' Second ', isCorrect: false },
  ] })), {
    question_text: 'Question?',
    question_type: 'mcq',
    points: 1,
    options: [{ option_text: 'First', is_correct: true }, { option_text: 'Second', is_correct: false }],
  });
});

test('quiz request mapping excludes unused blank option rows', () => {
  assert.deepEqual(toInstructorQuizQuestionInput(question({ options: [
    { id: 'o1', text: 'A', isCorrect: true },
    { id: 'o2', text: 'B', isCorrect: false },
    { id: 'o3', text: '  ', isCorrect: false },
  ] })).options, [
    { option_text: 'A', is_correct: true },
    { option_text: 'B', is_correct: false },
  ]);
});

test('short-answer request mapping always sends an empty options array', () => {
  assert.deepEqual(toInstructorQuizQuestionInput(question({ type: 'short_answer', options: [] })), {
    question_text: 'Which answer is correct?',
    question_type: 'short_answer',
    points: 1,
    options: [],
  });
});

test('quiz total is rounded to cents and capped at the API maximum', () => {
  assert.equal(sumInstructorQuizPoints([{ points: 1.005 }, { points: 2 }]), 3.01);
  assert.equal(validateInstructorQuizTotal([{ points: 400 }, { points: 599.99 }]), null);
  assert.match(validateInstructorQuizTotal([{ points: 500 }, { points: 500 }]), /999.99/);
  assert.match(validateInstructorQuizTotal([]), /at least one/);
});

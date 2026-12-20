import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canGenerateLectureSummary,
  canGenerateModuleFlashcards,
  getFlashcardGenerationMessage,
  getLectureSummaryState,
} from '../src/features/student/aiLearningToolsModel.ts';

test('lecture summary without transcript context is clearly represented as unavailable', () => {
  assert.deepEqual(getLectureSummaryState({
    status: 'no_context',
    lecture_id: 'lecture-1',
    lecture_title: 'Introduction',
    key_points: [],
    citations: [],
  }), {
    title: 'No indexed lecture material',
    message: 'The selected lecture has no indexed transcript context. No summary was generated.',
    showKeyPoints: false,
  });
});

test('completed lecture summary presentation uses only returned key point count', () => {
  assert.deepEqual(getLectureSummaryState({
    status: 'completed',
    lecture_id: 'lecture-1',
    lecture_title: 'Introduction',
    key_points: ['Point A', 'Point B'],
    citations: [],
  }), {
    title: 'Introduction',
    message: '2 key points generated from indexed lecture material.',
    showKeyPoints: true,
  });
});

test('flashcard notice distinguishes a persisted generation from a reused generation', () => {
  const response = {
    module_id: 'module-1',
    generation_id: 'generation-1',
    cards: [{ question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: 'A2' }],
    reused_existing_generation: true,
  };
  assert.equal(getFlashcardGenerationMessage(response), 'Loaded the previously saved set of 2 flashcards for this module.');
  assert.equal(getFlashcardGenerationMessage({ ...response, reused_existing_generation: false }), 'Generated and saved 2 flashcards for this module.');
});

test('AI learning tools require a real server-selected module and lecture', () => {
  assert.equal(canGenerateLectureSummary('lecture-1'), true);
  assert.equal(canGenerateLectureSummary('  '), false);
  assert.equal(canGenerateModuleFlashcards('module-1'), true);
  assert.equal(canGenerateModuleFlashcards(''), false);
});

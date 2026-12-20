import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRequestEmbeddingRecommendations,
  canRequestModuleMastery,
  getEmbeddingRecommendationsMessage,
  getModuleMasteryPresentation,
} from '../src/features/student/aiAdaptationModel.ts';

function mastery(overrides = {}) {
  return {
    course_id: '11111111-1111-4111-8111-111111111111',
    module_id: '22222222-2222-4222-8222-222222222222',
    module_title: 'Foundations',
    assessment_status: 'not_assessed',
    eligible_answer_count: 0,
    correct_answer_count: 0,
    mastery_percent: null,
    recommended_explanation_mode: 'intermediate',
    recommended_quiz_difficulty: 'intermediate',
    ...overrides,
  };
}

function recommendations(overrides = {}) {
  return {
    status: 'not_assessed',
    source_course_id: '11111111-1111-4111-8111-111111111111',
    source_module_id: null,
    source_module_title: null,
    source_mastery_percent: null,
    recommendations: [],
    ...overrides,
  };
}

test('not-assessed module mastery displays Not assessed rather than zero percent', () => {
  const result = getModuleMasteryPresentation(mastery());
  assert.equal(result.percentage, 'Not assessed');
  assert.equal(result.status, 'Not assessed yet');
  assert.equal(result.evidence, '0 correct of 0 eligible answers');
});

test('assessed module mastery displays the server percentage and evidence counts', () => {
  const result = getModuleMasteryPresentation(mastery({
    assessment_status: 'assessed',
    eligible_answer_count: 8,
    correct_answer_count: 5,
    mastery_percent: 62.5,
    recommended_explanation_mode: 'intermediate',
    recommended_quiz_difficulty: 'intermediate',
  }));
  assert.equal(result.percentage, '62.50%');
  assert.equal(result.status, 'Based on finalized quiz evidence');
  assert.equal(result.evidence, '5 correct of 8 eligible answers');
  assert.equal(result.explanationMode, 'intermediate');
  assert.equal(result.quizDifficulty, 'intermediate');
});

test('perfect mastery percentage formats without unnecessary decimal zeros', () => {
  assert.equal(getModuleMasteryPresentation(mastery({
    assessment_status: 'assessed', eligible_answer_count: 3, correct_answer_count: 3, mastery_percent: 100,
  })).percentage, '100%');
});

test('embedding recommendations explain when no eligible mastery evidence exists', () => {
  assert.match(getEmbeddingRecommendationsMessage(recommendations()), /Complete and finalize/);
});

test('embedding recommendations explain missing indexed source embeddings', () => {
  assert.match(getEmbeddingRecommendationsMessage(recommendations({
    status: 'source_embeddings_missing',
    source_module_id: '22222222-2222-4222-8222-222222222222',
    source_module_title: 'Foundations',
  })), /indexed embeddings are not available/);
});

test('embedding recommendations explain an empty eligible candidate set', () => {
  assert.match(getEmbeddingRecommendationsMessage(recommendations({
    status: 'no_candidates',
    source_module_id: '22222222-2222-4222-8222-222222222222',
    source_module_title: 'Foundations',
    source_mastery_percent: 25,
  })), /No eligible, approved free courses/);
});

test('embedding recommendations report only the returned candidate count', () => {
  assert.equal(getEmbeddingRecommendationsMessage(recommendations({
    status: 'recommended',
    source_module_id: '22222222-2222-4222-8222-222222222222',
    source_module_title: 'Foundations',
    source_mastery_percent: 25,
    recommendations: [{
      course_id: '33333333-3333-4333-8333-333333333333',
      course_title: 'Related course',
      module_id: '44444444-4444-4444-8444-444444444444',
      module_title: 'Related module',
      similarity: 0.8,
    }],
  })), '1 related free course module found from your lowest assessed module: Foundations.');
});

test('explicit adaptation actions require a non-empty server resource ID', () => {
  assert.equal(canRequestModuleMastery('module-id'), true);
  assert.equal(canRequestModuleMastery('  '), false);
  assert.equal(canRequestEmbeddingRecommendations('course-id'), true);
  assert.equal(canRequestEmbeddingRecommendations(''), false);
});

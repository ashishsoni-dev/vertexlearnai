import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAiTutorMode,
  isAiTutorMode,
  formatAiTutorDate,
  formatAiTutorTime,
  parseAiTutorCitations,
  formatAiTutorSourceLocation,
  makeAiTutorSessionLabel,
} from '../src/features/student/aiTutorModel.ts';

test('explanation mode labels preserve the server-supported modes', () => {
  assert.equal(formatAiTutorMode('beginner'), 'Beginner');
  assert.equal(formatAiTutorMode('intermediate'), 'Intermediate');
  assert.equal(formatAiTutorMode('advanced'), 'Advanced');
});

test('mode validation rejects unknown server values', () => {
  assert.equal(isAiTutorMode('beginner'), true);
  assert.equal(isAiTutorMode('admin'), false);
  assert.equal(isAiTutorMode(null), false);
});

test('date and time formatters handle valid and invalid timestamps', () => {
  assert.match(formatAiTutorDate('2026-12-03T08:30:00.000Z'), /03 Dec 2026/);
  assert.notEqual(formatAiTutorTime('2026-12-03T08:30:00.000Z'), 'Time unavailable');
  assert.equal(formatAiTutorDate('not-a-date'), 'Date unavailable');
  assert.equal(formatAiTutorTime('not-a-date'), 'Time unavailable');
});

test('citation parsing accepts only complete source records', () => {
  const parsed = parseAiTutorCitations([
    { chunk_id: 'chunk-1', lecture_id: 'lecture-1', lecture_title: 'Arrays', page_number: 3 },
    { chunk_id: 'chunk-2', lecture_id: 'lecture-2', lecture_title: 'Events', timestamp_seconds: 91 },
    { chunk_id: 'chunk-3', lecture_id: 'lecture-3', lecture_title: '' },
    { chunk_id: 4, lecture_id: 'lecture-4', lecture_title: 'Invalid' },
    null,
  ]);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].page_number, 3);
  assert.equal(parsed[1].timestamp_seconds, 91);
});

test('citation parser safely handles non-array values and invalid locations', () => {
  assert.deepEqual(parseAiTutorCitations(null), []);
  const [source] = parseAiTutorCitations([{
    chunk_id: 'chunk-1', lecture_id: 'lecture-1', lecture_title: 'Intro', timestamp_seconds: -3, page_number: 0,
  }]);
  assert.equal(source.timestamp_seconds, null);
  assert.equal(source.page_number, null);
});

test('source location prefers page numbers and formats timestamp seconds', () => {
  assert.equal(formatAiTutorSourceLocation({ chunk_id: 'c', lecture_id: 'l', lecture_title: 'A', page_number: 7 }), 'Page 7');
  assert.equal(formatAiTutorSourceLocation({ chunk_id: 'c', lecture_id: 'l', lecture_title: 'A', timestamp_seconds: 91 }), '1:31');
  assert.equal(formatAiTutorSourceLocation({ chunk_id: 'c', lecture_id: 'l', lecture_title: 'A' }), null);
});

test('session labels use server update dates and a safe fallback', () => {
  assert.match(makeAiTutorSessionLabel('2026-12-03T08:30:00.000Z', 0), /^Conversation · /);
  assert.equal(makeAiTutorSessionLabel('bad-date', 2), 'Conversation 3');
});

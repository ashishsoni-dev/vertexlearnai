import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterStudentLearningBookmarks,
  filterStudentLearningNotes,
  formatLearningTimestamp,
  getStudentLearningCenterStats,
  getStudentLectureOptions,
  normalizeLearningTimestampSeconds,
} from '../src/features/student/studentLearningCenterModel.ts';

const enrollments = [
  { progress: { percent: 100, completed_lectures: 4, total_lectures: 4 } },
  { progress: { percent: 37.5, completed_lectures: 3, total_lectures: 8 } },
];

const notes = [
  { id: 'n1', course_title: 'JavaScript', module_title: 'DOM', lecture_title: 'Events', content: 'Use event listeners' },
  { id: 'n2', course_title: 'Python', module_title: 'Data', lecture_title: 'Lists', content: 'Mutable sequence' },
];

const bookmarks = [
  { id: 'b1', course_title: 'JavaScript', module_title: 'DOM', lecture_title: 'Events' },
  { id: 'b2', course_title: 'Python', module_title: 'Data', lecture_title: 'Lists' },
];

test('Learning Center statistics use only server enrollment progress', () => {
  assert.deepEqual(getStudentLearningCenterStats(enrollments), {
    enrolledCourses: 2,
    completedCourses: 1,
    completedLessons: 7,
    totalLessons: 12,
  });
});

test('lecture options follow the server course curriculum and its order indexes', () => {
  const options = getStudentLectureOptions({
    course: { id: 'c1' },
    modules: [
      { id: 'm2', title: 'Second', order_index: 1, lectures: [{ id: 'l2', title: 'Lesson 2', order_index: 1, duration_seconds: 120 }] },
      { id: 'm1', title: 'First', order_index: 0, lectures: [{ id: 'l1', title: 'Lesson 1', order_index: 0, duration_seconds: null }] },
    ],
  });
  assert.deepEqual(options.map((item) => item.id), ['l1', 'l2']);
  assert.equal(options[0].moduleTitle, 'First');
  assert.equal(options[0].durationSeconds, null);
});

test('note search matches course, module, lecture and note content', () => {
  assert.deepEqual(filterStudentLearningNotes(notes, 'EVENT'), [notes[0]]);
  assert.deepEqual(filterStudentLearningNotes(notes, 'mutable'), [notes[1]]);
  assert.deepEqual(filterStudentLearningNotes(notes, '   '), notes);
});

test('bookmark search matches only the returned course and lecture labels', () => {
  assert.deepEqual(filterStudentLearningBookmarks(bookmarks, 'python'), [bookmarks[1]]);
  assert.deepEqual(filterStudentLearningBookmarks(bookmarks, 'unknown'), []);
});

test('timestamps are finite non-negative integer seconds and format correctly', () => {
  assert.equal(normalizeLearningTimestampSeconds(-8), 0);
  assert.equal(normalizeLearningTimestampSeconds(Number.NaN), 0);
  assert.equal(normalizeLearningTimestampSeconds(2.9), 2);
  assert.equal(normalizeLearningTimestampSeconds(3_000_000_000), 2_147_483_647);
  assert.equal(formatLearningTimestamp(125), '02:05');
  assert.equal(formatLearningTimestamp(3661), '01:01:01');
});

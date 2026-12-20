import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenStudentCourseLectures,
  getCompletedLectureIds,
  getSavedLecturePosition,
  getStudentPlayerInitialLectureId,
  normalizeStudentCourseProgress,
  formatLectureDuration,
  formatCourseDuration,
} from '../src/features/student/studentCoursePlayerModel.ts';

const courseResponse = {
  course: { id: 'course-1', title: 'Course', description: null, category: 'Development', difficulty: 'beginner', price: 0, pricing_tier: 'free', rating: null, rating_count: 0, status: 'approved', instructor_name: 'Instructor', created_at: '', updated_at: '' },
  modules: [
    { id: 'module-2', title: 'Second', description: null, order_index: 2, lectures: [
      { id: 'lecture-2b', title: 'Second B', description: null, duration_seconds: 180, order_index: 1, has_video: true, resource_count: 0 },
      { id: 'lecture-2a', title: 'Second A', description: null, duration_seconds: 120, order_index: 0, has_video: false, resource_count: 1 },
    ] },
    { id: 'module-1', title: 'First', description: null, order_index: 1, lectures: [
      { id: 'lecture-1', title: 'First lesson', description: 'Actual description', duration_seconds: null, order_index: 0, has_video: false, resource_count: 0 },
    ] },
  ],
};

function enrollment(progress = []) {
  return {
    id: 'enrollment-1', enrolled_at: '2026-01-01T00:00:00.000Z',
    course: { id: 'course-1', title: 'Course', description: null, category: 'Development', difficulty: 'beginner', price: 0 },
    progress: { completed_lectures: progress.filter((item) => item.completed).length, total_lectures: 3, percent: 33.33 },
    lecture_progress: progress,
  };
}

test('course player curriculum follows server module and lecture order and retains real IDs', () => {
  const lectures = flattenStudentCourseLectures(courseResponse.modules);
  assert.deepEqual(lectures.map((item) => item.id), ['lecture-1', 'lecture-2a', 'lecture-2b']);
  assert.deepEqual(lectures.map((item) => item.globalIndex), [0, 1, 2]);
  assert.equal(lectures[1].moduleId, 'module-2');
});

test('completed lecture IDs come only from server progress records', () => {
  const result = getCompletedLectureIds(enrollment([
    { lecture_id: 'lecture-1', watched_seconds: 20, completed: true, last_watched_at: null },
    { lecture_id: 'lecture-2a', watched_seconds: 10, completed: false, last_watched_at: null },
  ]));
  assert.deepEqual([...result], ['lecture-1']);
});

test('a valid requested lecture takes precedence over saved resume state', () => {
  const lectures = flattenStudentCourseLectures(courseResponse.modules);
  const record = enrollment([{ lecture_id: 'lecture-2a', watched_seconds: 45, completed: false, last_watched_at: '2026-12-03T10:00:00.000Z' }]);
  assert.equal(getStudentPlayerInitialLectureId(lectures, record, 'lecture-2b'), 'lecture-2b');
});

test('most recently watched unfinished lecture is selected for resume', () => {
  const lectures = flattenStudentCourseLectures(courseResponse.modules);
  const record = enrollment([
    { lecture_id: 'lecture-1', watched_seconds: 50, completed: false, last_watched_at: '2026-12-02T10:00:00.000Z' },
    { lecture_id: 'lecture-2a', watched_seconds: 25, completed: false, last_watched_at: '2026-12-03T10:00:00.000Z' },
  ]);
  assert.equal(getStudentPlayerInitialLectureId(lectures, record), 'lecture-2a');
});

test('first incomplete lecture is selected when there is no unfinished resume record', () => {
  const lectures = flattenStudentCourseLectures(courseResponse.modules);
  const record = enrollment([{ lecture_id: 'lecture-1', watched_seconds: 120, completed: true, last_watched_at: '2026-12-02T10:00:00.000Z' }]);
  assert.equal(getStudentPlayerInitialLectureId(lectures, record), 'lecture-2a');
});

test('last lecture is selected when the entire course is complete', () => {
  const lectures = flattenStudentCourseLectures(courseResponse.modules);
  const record = enrollment(lectures.map((lecture) => ({
    lecture_id: lecture.id,
    watched_seconds: 0,
    completed: true,
    last_watched_at: '2026-12-03T10:00:00.000Z',
  })));
  assert.equal(getStudentPlayerInitialLectureId(lectures, record), 'lecture-2b');
});

test('saved lecture position is a non-negative integer bounded by known duration', () => {
  const record = enrollment([{ lecture_id: 'lecture-2a', watched_seconds: 999, completed: false, last_watched_at: null }]);
  assert.equal(getSavedLecturePosition(record, 'lecture-2a', 180), 180);
  assert.equal(getSavedLecturePosition(record, 'lecture-2a', null), 999);
  assert.equal(getSavedLecturePosition(enrollment(), 'lecture-2a', 180), 0);
});

test('server progress display is bounded to zero through one hundred', () => {
  assert.equal(normalizeStudentCourseProgress(125), 100);
  assert.equal(normalizeStudentCourseProgress(-10), 0);
  assert.equal(normalizeStudentCourseProgress(Number.NaN), 0);
});

test('duration helpers do not invent durations when API values are absent', () => {
  const lectures = flattenStudentCourseLectures(courseResponse.modules);
  assert.equal(formatLectureDuration(null), 'Duration unavailable');
  assert.equal(formatLectureDuration(3661), '1 hr 2 min');
  assert.equal(formatCourseDuration(lectures), 'Duration unavailable');
  assert.equal(formatCourseDuration(lectures.filter((item) => item.duration_seconds !== null)), '5 min');
});

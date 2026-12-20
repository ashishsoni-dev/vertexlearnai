import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatEnrollmentDate,
  getEnrollmentStatus,
  getStudentDashboardStats,
  normalizeProgressPercent,
} from '../src/features/student/studentDashboardModel.ts';

function enrollment(id, percent, completed, total) {
  return {
    id,
    enrolled_at: '2026-12-02T10:00:00.000Z',
    course: {
      id: `course-${id}`,
      title: `Course ${id}`,
      description: null,
      category: 'Development',
      difficulty: 'Beginner',
      price: 0,
    },
    progress: {
      completed_lectures: completed,
      total_lectures: total,
      percent,
    },
    lecture_progress: [],
  };
}

test('dashboard aggregates only the supplied authenticated enrollment records', () => {
  const result = getStudentDashboardStats([
    enrollment('one', 50, 2, 4),
    enrollment('two', 100, 5, 5),
    enrollment('three', 0, 0, 3),
  ]);

  assert.deepEqual(result, {
    enrolledCourses: 3,
    inProgressCourses: 1,
    completedCourses: 1,
    lessonsCompleted: 7,
    totalLessons: 12,
    averageProgressPercent: 50,
  });
});

test('an empty enrollment list has zero counts and does not divide by zero', () => {
  assert.deepEqual(getStudentDashboardStats([]), {
    enrolledCourses: 0,
    inProgressCourses: 0,
    completedCourses: 0,
    lessonsCompleted: 0,
    totalLessons: 0,
    averageProgressPercent: 0,
  });
});

test('dashboard progress display is bounded to zero through one hundred', () => {
  assert.equal(normalizeProgressPercent(-5), 0);
  assert.equal(normalizeProgressPercent(57.4), 57);
  assert.equal(normalizeProgressPercent(140), 100);
  assert.equal(normalizeProgressPercent(Number.NaN), 0);
});

test('enrollment status follows server-calculated course progress', () => {
  assert.equal(getEnrollmentStatus(enrollment('new', 0, 0, 8)), 'NOT STARTED');
  assert.equal(getEnrollmentStatus(enrollment('active', 25, 2, 8)), 'IN PROGRESS');
  assert.equal(getEnrollmentStatus(enrollment('done', 100, 8, 8)), 'COMPLETED');
});

test('enrollment date formatter handles invalid data safely', () => {
  assert.equal(formatEnrollmentDate('not-a-date'), 'Date unavailable');
  assert.notEqual(formatEnrollmentDate('2026-12-02T10:00:00.000Z'), 'Date unavailable');
});

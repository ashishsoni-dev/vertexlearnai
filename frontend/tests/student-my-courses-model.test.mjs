import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterStudentEnrollments,
  getStudentMyCoursesCounts,
} from '../src/features/student/studentMyCoursesModel.ts';

function enrollment(id, title, category, difficulty, percent) {
  return {
    id: `enrollment-${id}`,
    enrolled_at: '2026-12-02T10:00:00.000Z',
    course: {
      id,
      title,
      description: `${title} course description`,
      category,
      difficulty,
      price: 0,
    },
    progress: {
      completed_lectures: percent === 100 ? 10 : Math.floor(percent / 10),
      total_lectures: 10,
      percent,
    },
    lecture_progress: [],
  };
}

const records = [
  enrollment('react', 'React Foundations', 'Development', 'beginner', 40),
  enrollment('sql', 'SQL for Analytics', 'Data', 'intermediate', 100),
  enrollment('design', 'Visual Design Basics', 'Design', null, 0),
];

test('My Courses counts are derived only from the supplied enrollments', () => {
  assert.deepEqual(getStudentMyCoursesCounts(records), {
    enrolled: 3,
    inProgress: 1,
    completed: 1,
  });
});

test('My Courses filters use server progress boundaries', () => {
  assert.deepEqual(filterStudentEnrollments(records, '', 'in-progress').map(({ course }) => course.id), ['react']);
  assert.deepEqual(filterStudentEnrollments(records, '', 'completed').map(({ course }) => course.id), ['sql']);
  assert.deepEqual(filterStudentEnrollments(records, '', 'all').map(({ course }) => course.id), ['react', 'sql', 'design']);
});

test('My Courses search matches title, category, description and difficulty', () => {
  assert.equal(filterStudentEnrollments(records, 'analytics', 'all')[0].course.id, 'sql');
  assert.equal(filterStudentEnrollments(records, 'development', 'all')[0].course.id, 'react');
  assert.equal(filterStudentEnrollments(records, 'intermediate', 'all')[0].course.id, 'sql');
});

test('My Courses search and status filters compose without mutating source records', () => {
  const before = records.map(({ id }) => id);
  const result = filterStudentEnrollments(records, 'react', 'in-progress');
  assert.deepEqual(result.map(({ course }) => course.id), ['react']);
  assert.deepEqual(records.map(({ id }) => id), before);
  assert.deepEqual(filterStudentEnrollments(records, 'react', 'completed'), []);
});

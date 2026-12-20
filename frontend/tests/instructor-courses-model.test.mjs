import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterManagedCourses,
  formatManagedCourseUpdatedAt,
  getCourseArtworkTone,
  managedCourseFilterCount,
  managedCoursePricingLabel,
  managedCourseStatusLabel,
} from '../src/features/instructor/instructorCoursesModel.ts';

const records = [
  { id: '1', title: 'Approved course', status: 'approved', category: 'Frontend Engineering', price: 0, updated_at: '2026-12-01T12:00:00.000Z' },
  { id: '2', title: 'Pending course', status: 'pending', category: 'Data & Analytics', price: 0, updated_at: '2026-12-02T12:00:00.000Z' },
  { id: '3', title: 'Needs changes', status: 'rejected', category: 'Design', price: 150, updated_at: 'invalid-date' },
  { id: '4', title: 'Archived course', status: 'archived', category: null, price: 0, updated_at: '2026-12-03T12:00:00.000Z' },
];

test('managed course status labels match server states', () => {
  assert.equal(managedCourseStatusLabel('pending'), 'Pending review');
  assert.equal(managedCourseStatusLabel('approved'), 'Approved');
  assert.equal(managedCourseStatusLabel('rejected'), 'Changes requested');
  assert.equal(managedCourseStatusLabel('archived'), 'Archived');
});

test('managed course filters include only the selected server status', () => {
  assert.deepEqual(filterManagedCourses(records, 'Pending').map((course) => course.id), ['2']);
  assert.deepEqual(filterManagedCourses(records, 'Rejected').map((course) => course.id), ['3']);
  assert.equal(managedCourseFilterCount(records, 'Approved'), 1);
  assert.equal(managedCourseFilterCount(records, 'All'), 4);
});

test('course artwork tone is derived safely from the actual category', () => {
  assert.equal(getCourseArtworkTone('Frontend Engineering'), 'cyan');
  assert.equal(getCourseArtworkTone('Data & Analytics'), 'green');
  assert.equal(getCourseArtworkTone('Design'), 'amber');
  assert.equal(getCourseArtworkTone(null), 'violet');
});

test('pricing labels never imply checkout is enabled', () => {
  assert.equal(managedCoursePricingLabel(0), 'Free course');
  assert.match(managedCoursePricingLabel(150), /checkout disabled/);
});

test('invalid update timestamps produce a safe unavailable label', () => {
  assert.equal(formatManagedCourseUpdatedAt('not-a-date'), 'Update date unavailable');
  assert.match(formatManagedCourseUpdatedAt('2026-12-03T12:00:00.000Z'), /^Updated /);
});

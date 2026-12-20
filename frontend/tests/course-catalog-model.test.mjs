import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCourseCatalogParams,
  formatCourseDifficulty,
  formatCourseRating,
  formatLectureDuration,
  getCourseCategories,
  getCourseLessonCount,
  getCourseResourceCount,
  getCourseVideoCount,
} from '../src/features/public/courseCatalogModel.ts';

test('catalog query maps supported filters to the Express contract', () => {
  assert.deepEqual(buildCourseCatalogParams({
    search: '  react  ', category: 'Development', difficulty: 'Intermediate', rating: '4.5+ stars', sort: 'Title A–Z', page: 2,
  }), {
    page: 2, limit: 12, sort: 'title_asc', q: 'react', category: 'Development', difficulty: 'intermediate', min_rating: 4.5,
  });
});

test('unrated filter is mutually exclusive with average-rating filters', () => {
  assert.deepEqual(buildCourseCatalogParams({
    search: '', category: 'All Courses', difficulty: 'All Levels', rating: 'Unrated', sort: 'Newest', page: 1,
  }), { page: 1, limit: 12, sort: 'newest', unrated: true });
});

test('category choices are unique, trimmed and sorted from API records', () => {
  assert.deepEqual(getCourseCategories([
    { category: 'Design' }, { category: 'Development' }, { category: 'Design' }, { category: null }, { category: ' ' },
  ]), ['Design', 'Development']);
});

test('course metadata helpers never invent missing difficulty or rating values', () => {
  assert.equal(formatCourseDifficulty(null), 'Not specified');
  assert.equal(formatCourseDifficulty('beginner'), 'Beginner');
  assert.equal(formatCourseRating(null, 0), 'Not rated yet');
  assert.equal(formatCourseRating(4.6, 3), '4.6 · 3 ratings');
});

test('curriculum counts and lecture durations use only returned data', () => {
  const modules = [
    { lectures: [{ has_video: true, resource_count: 2 }, { has_video: false, resource_count: 0 }] },
    { lectures: [{ has_video: true, resource_count: 1 }] },
  ];
  assert.equal(getCourseLessonCount(modules), 3);
  assert.equal(getCourseVideoCount(modules), 2);
  assert.equal(getCourseResourceCount(modules), 3);
  assert.equal(formatLectureDuration(45), '45 sec');
  assert.equal(formatLectureDuration(3660), '1 hr 1 min');
  assert.equal(formatLectureDuration(null), 'Duration not specified');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInstructorCourseBuilderDraft,
  createLocalBuilderId,
  formatDurationInput,
  getBuilderStatusLabel,
  isPersistedBuilderRecord,
  mapManagedCourseToBuilderDraft,
  nextUnusedOrderIndex,
  parseDurationInput,
  validateInstructorCourseDraft,
} from '../src/features/instructor/instructorCourseBuilderModel.ts';

const managedCourse = {
  course: {
    id: 'course-uuid',
    title: 'API Course',
    description: null,
    category: null,
    difficulty: null,
    price: 1499.5,
    pricing_tier: 'paid',
    status: 'rejected',
    instructor_name: 'Instructor',
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-02T10:00:00.000Z',
  },
  modules: [{
    id: 'module-uuid',
    title: 'Module One',
    description: null,
    order_index: 3,
    lectures: [{
      id: 'lecture-uuid',
      title: 'Lesson One',
      description: null,
      duration_seconds: 330,
      order_index: 2,
      has_video: false,
      resource_count: 0,
      transcript: null,
    }],
  }],
};

test('new course builder draft starts with no persisted record or curriculum', () => {
  const draft = createInstructorCourseBuilderDraft();
  assert.equal(draft.id, null);
  assert.equal(draft.status, 'unsaved');
  assert.equal(draft.price, 0);
  assert.equal(draft.category, null);
  assert.equal(draft.difficulty, null);
  assert.deepEqual(draft.modules, []);
});

test('managed course mapping preserves null metadata and actual server IDs and order', () => {
  const draft = mapManagedCourseToBuilderDraft(managedCourse);
  assert.equal(draft.id, 'course-uuid');
  assert.equal(draft.status, 'rejected');
  assert.equal(draft.price, 1499.5);
  assert.equal(draft.category, null);
  assert.equal(draft.difficulty, null);
  assert.equal(draft.modules[0].id, 'module-uuid');
  assert.equal(draft.modules[0].orderIndex, 3);
  assert.equal(draft.modules[0].lessons[0].id, 'lecture-uuid');
  assert.equal(draft.modules[0].lessons[0].durationText, '5:30');
});

test('duration conversion accepts minutes:seconds and safely rejects invalid input', () => {
  assert.equal(parseDurationInput('05:30'), 330);
  assert.equal(parseDurationInput('90:00'), 5400);
  assert.equal(parseDurationInput(''), null);
  assert.ok(Number.isNaN(parseDurationInput('5.5')));
  assert.ok(Number.isNaN(parseDurationInput('3:75')));
  assert.equal(formatDurationInput(330), '5:30');
  assert.equal(formatDurationInput(null), '');
});

test('new local curriculum IDs are distinguishable from server-owned IDs', () => {
  const moduleId = createLocalBuilderId('module');
  const lectureId = createLocalBuilderId('lecture');
  assert.ok(moduleId.startsWith('local-module-'));
  assert.ok(lectureId.startsWith('local-lecture-'));
  assert.equal(isPersistedBuilderRecord(moduleId), false);
  assert.equal(isPersistedBuilderRecord('d9ef6f0a-9b0b-44f2-9d75-7f4bcb2edc56'), true);
});

test('order allocation appends after the highest persisted index', () => {
  assert.equal(nextUnusedOrderIndex([{ orderIndex: 0 }, { orderIndex: 2 }]), 3);
  assert.equal(nextUnusedOrderIndex([]), 0);
});

test('course validation blocks missing required details and invalid lesson durations', () => {
  const draft = createInstructorCourseBuilderDraft();
  assert.match(validateInstructorCourseDraft(draft), /course title/i);
  draft.title = 'Course';
  draft.description = 'Description';
  draft.category = 'Development';
  draft.difficulty = 'beginner';
  draft.modules = [{
    id: createLocalBuilderId('module'), title: 'Module', description: '', orderIndex: 0,
    lessons: [{ id: createLocalBuilderId('lecture'), title: 'Lesson', description: '', durationText: '5.5', durationSeconds: null, orderIndex: 0 }],
  }];
  assert.match(validateInstructorCourseDraft(draft), /minutes:seconds/i);
  draft.modules[0].lessons[0].durationText = '05:30';
  assert.equal(validateInstructorCourseDraft(draft), null);
});

test('builder status labels are based on the API course status', () => {
  assert.equal(getBuilderStatusLabel('unsaved'), 'Not created');
  assert.equal(getBuilderStatusLabel('pending'), 'Pending review');
  assert.equal(getBuilderStatusLabel('approved'), 'Approved');
  assert.equal(getBuilderStatusLabel('rejected'), 'Changes requested');
  assert.equal(getBuilderStatusLabel('archived'), 'Archived');
});

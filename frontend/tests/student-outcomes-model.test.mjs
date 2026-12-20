import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getStudentBadgeIconVariant,
  getStudentCertificateFileName,
} from '../src/features/student/studentOutcomesModel.ts';

test('badge visuals map only the backend achievement names to known icon variants', () => {
  assert.equal(getStudentBadgeIconVariant('First Course Completed'), 'course');
  assert.equal(getStudentBadgeIconVariant('7-Day Learning Streak'), 'streak');
  assert.equal(getStudentBadgeIconVariant('Perfect Quiz Score'), 'quiz');
});

test('badge visuals fall back safely for new or unknown backend badge names', () => {
  assert.equal(getStudentBadgeIconVariant('  New achievement  '), 'default');
  assert.equal(getStudentBadgeIconVariant(''), 'default');
});

test('certificate download file names use a safe identifier', () => {
  assert.equal(getStudentCertificateFileName('123e4567-e89b-12d3-a456-426614174000'), 'vertexlearn-certificate-123e4567-e89b-12d3-a456-426614174000.pdf');
  assert.equal(getStudentCertificateFileName('../../unsafe/id'), 'vertexlearn-certificate-unsafeid.pdf');
});

test('certificate download file names remain valid when an identifier is empty', () => {
  assert.equal(getStudentCertificateFileName(''), 'vertexlearn-certificate-download.pdf');
});

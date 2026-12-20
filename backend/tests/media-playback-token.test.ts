import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createPlaybackToken, verifyPlaybackToken } from '../src/media/playback-token.js';

const secret = 'unit-test-media-playback-secret-32-bytes-minimum';

function claims() {
  return {
    sub: randomUUID(),
    tenant_id: randomUUID(),
    course_id: randomUUID(),
    lecture_id: randomUUID(),
  };
}

test('playback token is short-lived, scoped and verifiable', () => {
  const input = claims();
  const now = 1_800_000_000_000;
  const issued = createPlaybackToken(input, secret, now);
  const verified = verifyPlaybackToken(issued.token, secret, now + 1_000);

  assert.deepEqual(verified, issued.claims);
  assert.equal(issued.claims.exp - issued.claims.iat, 180);
  assert.equal(issued.claims.aud, 'vertexlearn-hls');
  assert.equal(issued.claims.scope, 'media:read');
  assert.notEqual(issued.claims.jti, input.sub);
});

test('playback token rejects tampering, expiry and wrong signing secret', () => {
  const now = 1_800_000_000_000;
  const token = createPlaybackToken(claims(), secret, now).token;
  const [payload, signature] = token.split('.');
  assert.ok(payload && signature);

  const changed = `${payload}.${signature.slice(0, -1)}${signature.endsWith('A') ? 'B' : 'A'}`;
  assert.equal(verifyPlaybackToken(changed, secret, now), null);
  assert.equal(verifyPlaybackToken(token, `${secret}-wrong`, now), null);
  assert.equal(verifyPlaybackToken(token, secret, now + 181_000), null);
});

test('playback token rejects non-canonical base64url signature encodings', () => {
  const now = 1_800_000_000_000;
  const token = createPlaybackToken(claims(), secret, now).token;
  const [payload, signature] = token.split('.');
  assert.ok(payload && signature);

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const finalIndex = alphabet.indexOf(signature[signature.length - 1]!);
  assert.ok(finalIndex >= 0 && finalIndex % 4 === 0 && finalIndex < 64);
  const finalCharacter = alphabet[finalIndex + 1]!;
  const nonCanonicalSignature = `${signature.slice(0, -1)}${finalCharacter}`;
  assert.equal(Buffer.from(nonCanonicalSignature, 'base64url').equals(Buffer.from(signature, 'base64url')), true);
  assert.equal(verifyPlaybackToken(`${payload}.${nonCanonicalSignature}`, secret, now), null);
});

test('playback token fails closed for short, placeholder and whitespace-padded secrets', () => {
  assert.throws(() => createPlaybackToken(claims(), 'short'), /secret/i);
  assert.throws(() => createPlaybackToken(claims(), 'REPLACE_WITH_A_LONG_PLACEHOLDER_SECRET_VALUE'), /secret/i);
  assert.throws(() => createPlaybackToken(claims(), ` ${secret}`), /secret/i);
  assert.equal(verifyPlaybackToken('bad.token', 'short'), null);
});

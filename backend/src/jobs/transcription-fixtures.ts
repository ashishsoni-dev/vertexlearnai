import { Buffer } from 'node:buffer';

export const SYNTHETIC_TRANSCRIPTION_FIXTURE_ID = 'synthetic-silence-wav-v1' as const;

export interface SyntheticTranscriptionFixture {
  fileName: 'synthetic-lecture-audio.wav';
  sourceTitle: 'Synthetic lecture audio transport fixture';
  durationSeconds: 1;
  audioWav: Buffer;
}

/**
 * A deterministic, one-second, 16 kHz mono PCM silence WAV. This fixture is
 * deliberately non-speech: provider behaviour is never inferred from it.
 * P4 tests inject a fake transcription service; the live Gemini flag stays off.
 */
function createSilentWav(): Buffer {
  const sampleRate = 16_000;
  const channels = 1;
  const bitsPerSample = 16;
  const frameCount = sampleRate;
  const dataBytes = frameCount * channels * (bitsPerSample / 8);
  const wav = Buffer.alloc(44 + dataBytes);

  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8, 'ascii');
  wav.write('fmt ', 12, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  wav.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  wav.writeUInt16LE(bitsPerSample, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(dataBytes, 40);
  // Buffer.alloc keeps all PCM samples at zero (silence).
  return wav;
}

export function getSyntheticTranscriptionFixture(
  fixtureId: typeof SYNTHETIC_TRANSCRIPTION_FIXTURE_ID,
): SyntheticTranscriptionFixture {
  if (fixtureId !== SYNTHETIC_TRANSCRIPTION_FIXTURE_ID) {
    throw new Error('Unsupported synthetic transcription fixture.');
  }
  return {
    fileName: 'synthetic-lecture-audio.wav',
    sourceTitle: 'Synthetic lecture audio transport fixture',
    durationSeconds: 1,
    audioWav: createSilentWav(),
  };
}

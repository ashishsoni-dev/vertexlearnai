/** P4-5A fixtures are synthetic, immutable source text embedded in the backend. */
export const SYNTHETIC_INGESTION_FIXTURE_ID = 'synthetic-http-lecture-v1' as const;

export interface SyntheticIngestionFixture {
  fileName: string;
  sourceTitle: string;
  content: string;
}

const syntheticFixtures: Record<typeof SYNTHETIC_INGESTION_FIXTURE_ID, SyntheticIngestionFixture> = {
  [SYNTHETIC_INGESTION_FIXTURE_ID]: {
    fileName: 'synthetic-http-lecture.vtt',
    sourceTitle: 'Synthetic HTTP fundamentals lecture',
    content: [
      'WEBVTT',
      '',
      '00:00:01.000 --> 00:00:05.000',
      'HTTP requests contain a method, a target, headers, and sometimes a body.',
      '',
      '00:00:06.000 --> 00:00:11.000',
      'A response contains a status code, headers, and an optional representation.',
      '',
      '00:00:12.000 --> 00:00:18.000',
      'Idempotent methods can be repeated without changing the intended result after the first successful request.',
      '',
    ].join('\n'),
  },
};

export function getSyntheticIngestionFixture(
  fixtureId: string,
): SyntheticIngestionFixture {
  if (fixtureId !== SYNTHETIC_INGESTION_FIXTURE_ID) {
    throw new Error('Unsupported synthetic ingestion fixture.');
  }
  return syntheticFixtures[SYNTHETIC_INGESTION_FIXTURE_ID];
}

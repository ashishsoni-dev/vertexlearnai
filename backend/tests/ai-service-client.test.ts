import assert from 'node:assert/strict';
import test from 'node:test';
import { AiServiceClient } from '../src/ai/ai-service-client.js';
import { AppError } from '../src/utils/app-error.js';

const INTERNAL_TOKEN = 'test-only-internal-service-token-1234567890';
const REQUEST_ID = 'test-request-123';

function makeClient(fetcher: typeof fetch, timeoutMs = 1000) {
  return new AiServiceClient({
    baseUrl: 'http://127.0.0.1:8100',
    internalToken: INTERNAL_TOKEN,
    timeoutMs,
  }, fetcher);
}

test('AI service client fails closed when internal service credentials are absent', async () => {
  const client = new AiServiceClient({ baseUrl: 'http://127.0.0.1:8100' }, async () => {
    throw new Error('fetch must not be called without credentials');
  });

  await assert.rejects(
    client.startTutorSession({ context: {}, mode: 'intermediate' }, REQUEST_ID),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 503
      && error.code === 'AI_SERVICE_UNAVAILABLE',
  );
});

test('AI service client forwards internal token, request ID and trusted JSON only server-side', async () => {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  const client = makeClient(async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return Response.json({
      session_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
      mode: 'intermediate',
    }, { status: 201 });
  });

  const result = await client.startTutorSession({
    context: { tenant_id: 'tenant', user_id: 'user', role: 'student', course_id: 'course' },
    mode: 'intermediate',
  }, REQUEST_ID);

  assert.equal(capturedUrl, 'http://127.0.0.1:8100/_internal/v1/ai/chat/sessions');
  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get('x-internal-service-token'), INTERNAL_TOKEN);
  assert.equal(headers.get('x-request-id'), REQUEST_ID);
  assert.equal(headers.get('authorization'), null);
  assert.equal(capturedInit?.method, 'POST');
  assert.deepEqual(result, {
    session_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
    mode: 'intermediate',
  });
});

test('AI service client redacts upstream quota detail and maps HTTP 429 safely', async () => {
  const client = makeClient(async () => Response.json({ detail: `private ${INTERNAL_TOKEN}` }, { status: 429 }));

  await assert.rejects(
    client.startTutorSession({ context: {}, mode: 'intermediate' }, REQUEST_ID),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 429
      && error.code === 'AI_QUOTA_LIMIT'
      && !error.message.includes(INTERNAL_TOKEN),
  );
});

test('AI service client maps provider failures to a safe unavailable response', async () => {
  const client = makeClient(async () => Response.json({ detail: 'private stack trace' }, { status: 500 }));

  await assert.rejects(
    client.startTutorSession({ context: {}, mode: 'intermediate' }, REQUEST_ID),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 503
      && error.code === 'AI_SERVICE_UNAVAILABLE'
      && !error.message.includes('private stack trace'),
  );
});

test('AI service client converts bounded request timeouts into a safe 503', async () => {
  const client = makeClient(async (_input, init) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  }), 5);

  await assert.rejects(
    client.startTutorSession({ context: {}, mode: 'intermediate' }, REQUEST_ID),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 503
      && error.code === 'AI_SERVICE_TIMEOUT',
  );
});

test('AI service client rejects malformed or oversized FastAPI responses', async () => {
  const malformed = makeClient(async () => new Response('{not json', { status: 201 }));
  const oversized = makeClient(async () => new Response('x'.repeat(1_048_577), { status: 201 }));

  for (const client of [malformed, oversized]) {
    await assert.rejects(
      client.startTutorSession({ context: {}, mode: 'intermediate' }, REQUEST_ID),
      (error: unknown) => error instanceof AppError
        && error.statusCode === 503
        && error.code === 'AI_SERVICE_INVALID_RESPONSE',
    );
  }
});


test('AI learning-tools client calls the private summary, flashcard and quiz-draft routes with validated responses', async () => {
  const calls: Array<{ url: string; body: unknown; token: string | null; requestId: string | null }> = [];
  const client = makeClient(async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as unknown;
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      body,
      token: headers.get('x-internal-service-token'),
      requestId: headers.get('x-request-id'),
    });
    if (url.endsWith('/lectures/summary')) {
      return Response.json({
        status: 'no_context',
        lecture_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        lecture_title: 'No transcript',
        key_points: [],
        citations: [],
      });
    }
    if (url.endsWith('/modules/flashcards')) {
      return Response.json({
        module_id: '2d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        generation_id: '3d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        cards: [{ question: 'Question', answer: 'Answer' }],
        reused_existing_generation: false,
      });
    }
    return Response.json({
      quiz_id: '4d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
      status: 'review_required',
      is_published: false,
      questions: Array.from({ length: 5 }, () => ({
        question: 'Question', options: ['A', 'B'], correct_option_indices: [0], explanation: '',
      })),
    });
  });

  const context = { tenant_id: 'tenant', user_id: 'user', role: 'student', course_id: 'course' };
  const summary = await client.summarizeLecture({ context }, REQUEST_ID);
  const flashcards = await client.generateFlashcards({ context: { ...context, module_id: 'module' }, card_count: 10 }, REQUEST_ID);
  const quizDraft = await client.generateQuizDraft({ context: { ...context, module_id: 'module', lecture_id: 'lecture', role: 'instructor' }, question_count: 5 }, REQUEST_ID);

  assert.equal(summary.status, 'no_context');
  assert.equal(flashcards.cards.length, 1);
  assert.equal(quizDraft.is_published, false);
  assert.deepEqual(calls.map((call) => call.url), [
    'http://127.0.0.1:8100/_internal/v1/ai/learning-tools/lectures/summary',
    'http://127.0.0.1:8100/_internal/v1/ai/learning-tools/modules/flashcards',
    'http://127.0.0.1:8100/_internal/v1/ai/learning-tools/lectures/quiz-drafts',
  ]);
  assert.ok(calls.every((call) => call.token === INTERNAL_TOKEN && call.requestId === REQUEST_ID));
});

test('AI adaptation client calls only the private mastery and embedding recommendation routes with validated responses', async () => {
  const calls: Array<{ url: string; body: unknown; token: string | null; requestId: string | null }> = [];
  const client = makeClient(async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as unknown;
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      body,
      token: headers.get('x-internal-service-token'),
      requestId: headers.get('x-request-id'),
    });
    if (url.endsWith('/module-mastery')) {
      return Response.json({
        course_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        module_id: '2d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        module_title: 'Foundations',
        assessment_status: 'not_assessed',
        eligible_answer_count: 0,
        correct_answer_count: 0,
        mastery_percent: null,
        recommended_explanation_mode: 'intermediate',
        recommended_quiz_difficulty: 'intermediate',
      });
    }
    return Response.json({
      status: 'recommended',
      source_course_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
      source_module_id: '2d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
      source_module_title: 'Foundations',
      source_mastery_percent: 35,
      recommendations: [{
        course_id: '3d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        course_title: 'Next course',
        module_id: '4d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
        module_title: 'Related module',
        similarity: 0.82,
      }],
    });
  });

  const context = { tenant_id: 'tenant', user_id: 'user', role: 'student', course_id: 'course' };
  const mastery = await client.getModuleMastery({ context: { ...context, module_id: 'module' } }, REQUEST_ID);
  const recommendations = await client.getEmbeddingRecommendations({ context, top_k: 3 }, REQUEST_ID);

  assert.equal(mastery.assessment_status, 'not_assessed');
  assert.equal(mastery.mastery_percent, null);
  assert.equal(recommendations.status, 'recommended');
  assert.equal(recommendations.recommendations.length, 1);
  assert.deepEqual(calls.map((call) => call.url), [
    'http://127.0.0.1:8100/_internal/v1/ai/adaptation/module-mastery',
    'http://127.0.0.1:8100/_internal/v1/ai/adaptation/embedding-recommendations',
  ]);
  assert.ok(calls.every((call) => call.token === INTERNAL_TOKEN && call.requestId === REQUEST_ID));
  assert.deepEqual(calls[1]?.body, { context, top_k: 3 });
});

test('AI adaptation client accepts truthful no-candidate and missing-source-embedding outcomes', async () => {
  const responseFactory = (payload: unknown) => makeClient(async () => Response.json(payload));
  const sourceCourseId = '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10';
  const sourceModuleId = '2d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10';
  const base = {
    source_course_id: sourceCourseId,
    source_module_id: sourceModuleId,
    source_module_title: 'Foundations',
    source_mastery_percent: 35,
    recommendations: [],
  };
  const missing = await responseFactory({ ...base, status: 'source_embeddings_missing' })
    .getEmbeddingRecommendations({ context: {}, top_k: 3 }, REQUEST_ID);
  const empty = await responseFactory({ ...base, status: 'no_candidates' })
    .getEmbeddingRecommendations({ context: {}, top_k: 3 }, REQUEST_ID);

  assert.equal(missing.status, 'source_embeddings_missing');
  assert.equal(empty.status, 'no_candidates');
  assert.deepEqual(missing.recommendations, []);
  assert.deepEqual(empty.recommendations, []);
});

test('AI adaptation client rejects inconsistent mastery and recommendation payloads', async () => {
  const malformedMastery = makeClient(async () => Response.json({
    course_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
    module_id: '2d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
    module_title: 'Foundations',
    assessment_status: 'not_assessed',
    eligible_answer_count: 0,
    correct_answer_count: 0,
    mastery_percent: 0,
    recommended_explanation_mode: 'intermediate',
    recommended_quiz_difficulty: 'intermediate',
  }));
  const malformedRecommendations = makeClient(async () => Response.json({
    status: 'not_assessed',
    source_course_id: '1d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
    source_module_id: null,
    source_module_title: null,
    source_mastery_percent: null,
    recommendations: [{
      course_id: '3d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
      course_title: 'Not permitted candidate',
      module_id: '4d3c5b7a-9e2f-4d61-8a3b-0c2d4e6f8a10',
      module_title: 'Related module',
      similarity: 0.8,
    }],
  }));

  await assert.rejects(
    malformedMastery.getModuleMastery({ context: {} }, REQUEST_ID),
    (error: unknown) => error instanceof AppError && error.code === 'AI_SERVICE_INVALID_RESPONSE',
  );
  await assert.rejects(
    malformedRecommendations.getEmbeddingRecommendations({ context: {}, top_k: 3 }, REQUEST_ID),
    (error: unknown) => error instanceof AppError && error.code === 'AI_SERVICE_INVALID_RESPONSE',
  );
});

test('AI learning-tools client rejects an invalid response without exposing the upstream payload', async () => {
  const privateDetail = 'private provider output';
  const client = makeClient(async () => Response.json({ detail: privateDetail, unexpected: true }));
  await assert.rejects(
    client.summarizeLecture({ context: {} }, REQUEST_ID),
    (error: unknown) => error instanceof AppError
      && error.statusCode === 503
      && error.code === 'AI_SERVICE_INVALID_RESPONSE'
      && !error.message.includes(privateDetail),
  );
});

test('AI ingestion client forwards only the private synthetic fixture preparation contract', async () => {
  let capturedUrl = '';
  let capturedBody: unknown;
  let capturedHeaders: Headers | undefined;
  const client = makeClient(async (input, init) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body));
    capturedHeaders = new Headers(init?.headers);
    return Response.json({
      job_id: 'aiingest_37cbb915adbf5bb8f62fd7cec5f978b67d261f37a7a6b1ed',
      source_hash: '5344b36b2da8a150f78a9087447b4d088f385a46cd270f7a983a9a2751458227',
      source_type: 'lecture_transcript',
      classification: 'synthetic',
      mime_type: 'text/vtt',
      segments_extracted: 3,
      characters_extracted: 230,
      chunks_prepared: 3,
    });
  });

  const result = await client.prepareIngestion({
    file_name: 'synthetic-http-lecture.vtt',
    source_bytes_base64: 'V0VCVlRUCg==',
    provenance: {
      tenant_id: '00000000-0000-4000-8000-000000000001',
      course_id: '00000000-0000-4000-8000-000000000002',
      module_id: '00000000-0000-4000-8000-000000000003',
      lecture_id: '00000000-0000-4000-8000-000000000004',
      source_type: 'lecture_transcript',
      classification: 'synthetic',
      source_title: 'Synthetic HTTP fundamentals lecture',
    },
  }, REQUEST_ID);

  assert.equal(capturedUrl, 'http://127.0.0.1:8100/_internal/v1/ai/ingestion/prepare');
  assert.equal(capturedHeaders?.get('x-internal-service-token'), INTERNAL_TOKEN);
  assert.equal(capturedHeaders?.get('x-request-id'), REQUEST_ID);
  assert.equal(capturedHeaders?.get('authorization'), null);
  assert.deepEqual(capturedBody, {
    file_name: 'synthetic-http-lecture.vtt',
    source_bytes_base64: 'V0VCVlRUCg==',
    provenance: {
      tenant_id: '00000000-0000-4000-8000-000000000001',
      course_id: '00000000-0000-4000-8000-000000000002',
      module_id: '00000000-0000-4000-8000-000000000003',
      lecture_id: '00000000-0000-4000-8000-000000000004',
      source_type: 'lecture_transcript',
      classification: 'synthetic',
      source_title: 'Synthetic HTTP fundamentals lecture',
    },
  });
  assert.equal(result.chunks_prepared, 3);
});

 test('AI ingestion client rejects response payloads that do not satisfy the safe summary contract', async () => {
  const privateContent = 'source text must not be accepted as a result field';
  const client = makeClient(async () => Response.json({
    job_id: 'aiingest_37cbb915adbf5bb8f62fd7cec5f978b67d261f37a7a6b1ed',
    source_hash: '5344b36b2da8a150f78a9087447b4d088f385a46cd270f7a983a9a2751458227',
    source_type: 'lecture_transcript',
    classification: 'synthetic',
    mime_type: 'text/vtt',
    segments_extracted: 3,
    characters_extracted: 230,
    chunks_prepared: 3,
    content: privateContent,
  }));

  await assert.rejects(
    client.prepareIngestion({
      file_name: 'synthetic-http-lecture.vtt',
      source_bytes_base64: 'V0VCVlRUCg==',
      provenance: {
        tenant_id: '00000000-0000-4000-8000-000000000001',
        course_id: '00000000-0000-4000-8000-000000000002',
        module_id: '00000000-0000-4000-8000-000000000003',
        lecture_id: '00000000-0000-4000-8000-000000000004',
        source_type: 'lecture_transcript',
        classification: 'synthetic',
        source_title: 'Synthetic HTTP fundamentals lecture',
      },
    }, REQUEST_ID),
    (error: unknown) => error instanceof AppError
      && error.code === 'AI_SERVICE_INVALID_RESPONSE'
      && !error.message.includes(privateContent),
  );
});


test('AI transcription client calls the private route with server-asserted synthetic provenance and bounded response contract', async () => {
  let capturedUrl = '';
  let capturedBody: unknown;
  let capturedHeaders: Headers | null = null;
  const response = {
    tenant_id: '00000000-0000-4000-8000-000000000001',
    course_id: '00000000-0000-4000-8000-000000000002',
    module_id: '00000000-0000-4000-8000-000000000003',
    lecture_id: '00000000-0000-4000-8000-000000000004',
    source_title: 'Synthetic lecture audio transport fixture',
    source_classification: 'synthetic',
    source_reference: null,
    source_sha256: 'a'.repeat(64),
    audio_duration_seconds: 1,
    transcript: 'A synthetic test transcript for orchestration only.',
    model_id: 'gemini-3.5-transcribe',
    provider_input_tokens: 25,
  };
  const client = makeClient(async (input, init) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body ?? '{}')) as unknown;
    capturedHeaders = new Headers(init?.headers);
    return Response.json(response);
  });
  const input = {
    context: {
      tenant_id: response.tenant_id,
      user_id: '00000000-0000-4000-8000-000000000005',
      role: 'instructor' as const,
      course_id: response.course_id,
      module_id: response.module_id,
      lecture_id: response.lecture_id,
      request_id: REQUEST_ID,
    },
    audio_wav_base64: Buffer.from('synthetic-wav-bytes').toString('base64'),
    source_classification: 'synthetic' as const,
    gemini_free_data_boundary_verified: true as const,
    source_title: response.source_title,
  };

  const result = await client.transcribeLecture(input, REQUEST_ID);
  assert.equal(result.transcript, response.transcript);
  assert.equal(capturedUrl, 'http://127.0.0.1:8100/_internal/v1/ai/ingestion/lectures/transcriptions');
  assert.deepEqual(capturedBody, input);
  assert.equal(capturedHeaders?.get('x-internal-service-token'), INTERNAL_TOKEN);
  assert.equal(capturedHeaders?.get('x-request-id'), REQUEST_ID);
  assert.equal(capturedHeaders?.get('authorization'), null);
});

test('AI transcription client rejects a response that crosses its trusted resource scope', async () => {
  const client = makeClient(async () => Response.json({
    tenant_id: '00000000-0000-4000-8000-000000000099',
    course_id: '00000000-0000-4000-8000-000000000002',
    module_id: '00000000-0000-4000-8000-000000000003',
    lecture_id: '00000000-0000-4000-8000-000000000004',
    source_title: 'Synthetic lecture audio transport fixture',
    source_classification: 'synthetic', source_reference: null,
    source_sha256: 'a'.repeat(64), audio_duration_seconds: 1,
    transcript: 'Synthetic transcript.', model_id: 'gemini-3.5-transcribe', provider_input_tokens: 25,
  }));
  await assert.rejects(client.transcribeLecture({
    context: {
      tenant_id: '00000000-0000-4000-8000-000000000001',
      user_id: '00000000-0000-4000-8000-000000000005', role: 'instructor',
      course_id: '00000000-0000-4000-8000-000000000002',
      module_id: '00000000-0000-4000-8000-000000000003',
      lecture_id: '00000000-0000-4000-8000-000000000004', request_id: REQUEST_ID,
    },
    audio_wav_base64: Buffer.from('synthetic-wav-bytes').toString('base64'),
    source_classification: 'synthetic', gemini_free_data_boundary_verified: true,
    source_title: 'Synthetic lecture audio transport fixture',
  }, REQUEST_ID), (error: unknown) => error instanceof AppError
    && error.statusCode === 503
    && error.code === 'AI_SERVICE_INVALID_RESPONSE');
});

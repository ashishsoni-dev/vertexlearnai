import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

const explanationModeSchema = z.enum(['beginner', 'intermediate', 'advanced']);

export const startTutorSessionResponseSchema = z.object({
  session_id: z.string().uuid(),
  mode: explanationModeSchema,
}).strict();

export const tutorMessageResponseSchema = z.object({
  reply: z.string().min(1),
  sources: z.array(z.object({
    chunk_id: z.string().uuid(),
    lecture_id: z.string().uuid(),
    lecture_title: z.string().min(1).max(200),
    timestamp_seconds: z.number().int().nonnegative().nullable().optional(),
    page_number: z.number().int().positive().nullable().optional(),
  }).strict()),
  mode: explanationModeSchema,
  no_context: z.boolean(),
  recommended_mode: explanationModeSchema.nullable().optional(),
}).strict();

export const setTutorModeResponseSchema = z.object({
  mode: explanationModeSchema,
}).strict();

const learningCitationSchema = z.object({
  chunk_id: z.string().uuid(),
  lecture_id: z.string().uuid(),
  lecture_title: z.string().min(1).max(200),
  timestamp_seconds: z.number().int().nonnegative().nullable().optional(),
  page_number: z.number().int().positive().nullable().optional(),
}).strict();

export const lectureSummaryResponseSchema = z.object({
  status: z.enum(['completed', 'no_context']),
  lecture_id: z.string().uuid(),
  lecture_title: z.string().min(1).max(200),
  key_points: z.array(z.string()).max(12),
  citations: z.array(learningCitationSchema).max(20),
}).strict().superRefine((value, context) => {
  if (value.status === 'no_context' && (value.key_points.length > 0 || value.citations.length > 0)) {
    context.addIssue({ code: 'custom', message: 'No-context summaries must not contain generated content.' });
  }
  if (value.status === 'completed' && value.key_points.length === 0) {
    context.addIssue({ code: 'custom', message: 'Completed summaries require at least one key point.' });
  }
});

export const flashcardResponseSchema = z.object({
  module_id: z.string().uuid(),
  generation_id: z.string().uuid(),
  cards: z.array(z.object({
    question: z.string().min(1).max(1000),
    answer: z.string().min(1).max(3000),
  }).strict()).min(1).max(30),
  reused_existing_generation: z.boolean(),
}).strict();

export const moduleMasteryResponseSchema = z.object({
  course_id: z.string().uuid(),
  module_id: z.string().uuid(),
  module_title: z.string().min(1).max(200),
  assessment_status: z.enum(['assessed', 'not_assessed']),
  eligible_answer_count: z.number().int().nonnegative(),
  correct_answer_count: z.number().int().nonnegative(),
  mastery_percent: z.number().finite().min(0).max(100).nullable(),
  recommended_explanation_mode: explanationModeSchema,
  recommended_quiz_difficulty: explanationModeSchema,
}).strict().superRefine((value, context) => {
  if (value.correct_answer_count > value.eligible_answer_count) {
    context.addIssue({ code: 'custom', message: 'Correct answer count cannot exceed eligible answer count.' });
  }
  if (value.assessment_status === 'not_assessed'
    && (value.eligible_answer_count !== 0 || value.correct_answer_count !== 0 || value.mastery_percent !== null)) {
    context.addIssue({ code: 'custom', message: 'Not-assessed mastery must have null percent and zero counts.' });
  }
  if (value.assessment_status === 'assessed'
    && (value.eligible_answer_count === 0 || value.mastery_percent === null)) {
    context.addIssue({ code: 'custom', message: 'Assessed mastery requires eligible answers and a percentage.' });
  }
});

export const lectureTranscriptionResponseSchema = z.object({
  tenant_id: z.string().uuid(),
  course_id: z.string().uuid(),
  module_id: z.string().uuid(),
  lecture_id: z.string().uuid(),
  source_title: z.string().min(1).max(200),
  source_classification: z.literal('synthetic'),
  source_reference: z.string().max(1000).nullable(),
  source_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  audio_duration_seconds: z.number().int().min(1).max(3600),
  transcript: z.string().min(1).max(500_000),
  model_id: z.literal('gemini-3.5-transcribe'),
  provider_input_tokens: z.number().int().nonnegative().nullable().optional(),
}).strict();

export const preparedIngestionResponseSchema = z.object({
  job_id: z.string().regex(/^aiingest_[a-f0-9]{48}$/),
  source_hash: z.string().regex(/^[a-f0-9]{64}$/),
  source_type: z.literal('lecture_transcript'),
  classification: z.literal('synthetic'),
  mime_type: z.enum(['text/plain', 'text/vtt', 'application/x-subrip']),
  segments_extracted: z.number().int().min(1).max(50_000),
  characters_extracted: z.number().int().min(1).max(1_000_000),
  chunks_prepared: z.number().int().min(1).max(50_000),
}).strict();

export const embeddingRecommendationsResponseSchema = z.object({
  status: z.enum(['recommended', 'not_assessed', 'source_embeddings_missing', 'no_candidates']),
  source_course_id: z.string().uuid(),
  source_module_id: z.string().uuid().nullable(),
  source_module_title: z.string().min(1).max(200).nullable(),
  source_mastery_percent: z.number().finite().min(0).max(100).nullable(),
  recommendations: z.array(z.object({
    course_id: z.string().uuid(),
    course_title: z.string().min(1).max(200),
    module_id: z.string().uuid(),
    module_title: z.string().min(1).max(200),
    similarity: z.number().finite().min(-1).max(1),
  }).strict()).max(5),
}).strict().superRefine((value, context) => {
  if (value.status === 'not_assessed') {
    if (value.source_module_id !== null || value.recommendations.length > 0) {
      context.addIssue({ code: 'custom', message: 'Not-assessed recommendations cannot include a source module or candidates.' });
    }
  } else if (value.source_module_id === null || value.source_module_title === null) {
    context.addIssue({ code: 'custom', message: 'A source module is required after mastery is assessed.' });
  }
  if (value.status === 'recommended' && value.recommendations.length === 0) {
    context.addIssue({ code: 'custom', message: 'Recommended status requires at least one candidate.' });
  }
  if (value.status !== 'recommended' && value.recommendations.length > 0) {
    context.addIssue({ code: 'custom', message: 'Only recommended status may contain candidates.' });
  }
});

export const quizDraftResponseSchema = z.object({
  quiz_id: z.string().uuid(),
  status: z.literal('review_required'),
  is_published: z.literal(false),
  questions: z.array(z.object({
    question: z.string().min(1).max(1000),
    options: z.array(z.string().min(1)).min(2).max(6),
    correct_option_indices: z.array(z.number().int().nonnegative()).min(1),
    explanation: z.string().max(2000),
  }).strict().superRefine((question, context) => {
    if (new Set(question.correct_option_indices).size !== question.correct_option_indices.length
      || question.correct_option_indices.some((index) => index >= question.options.length)) {
      context.addIssue({ code: 'custom', message: 'Correct option indexes must be unique and reference returned options.' });
    }
  })).min(5).max(10),
}).strict();

export type ExplanationMode = z.infer<typeof explanationModeSchema>;
export type LectureSummaryResponse = z.infer<typeof lectureSummaryResponseSchema>;
export type FlashcardResponse = z.infer<typeof flashcardResponseSchema>;
export type QuizDraftResponse = z.infer<typeof quizDraftResponseSchema>;
export type ModuleMasteryResponse = z.infer<typeof moduleMasteryResponseSchema>;
export type EmbeddingRecommendationsResponse = z.infer<typeof embeddingRecommendationsResponseSchema>;
export type PreparedIngestionResponse = z.infer<typeof preparedIngestionResponseSchema>;
export type LectureTranscriptionResponse = z.infer<typeof lectureTranscriptionResponseSchema>;
export type StartTutorSessionResponse = z.infer<typeof startTutorSessionResponseSchema>;
export type TutorMessageResponse = z.infer<typeof tutorMessageResponseSchema>;
export type SetTutorModeResponse = z.infer<typeof setTutorModeResponseSchema>;

const MAX_RESPONSE_BYTES = 1_048_576;
const MAX_TRANSCRIPTION_RESPONSE_BYTES = 2_200_000;
const MAX_TRANSCRIPTION_TIMEOUT_MS = 305_000;

export interface AiServiceClientConfig {
  baseUrl?: string;
  internalToken?: string;
  timeoutMs?: number;
}

interface AiServiceRequestOptions {
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export class AiServiceClient {
  private readonly baseUrl: string;
  private readonly internalToken: string | undefined;
  private readonly timeoutMs: number;
  private readonly fetcher: typeof fetch;

  constructor(config: AiServiceClientConfig, fetcher: typeof fetch = fetch) {
    this.baseUrl = config.baseUrl ?? '';
    this.internalToken = config.internalToken;
    this.timeoutMs = config.timeoutMs ?? 20_000;
    this.fetcher = fetcher;
  }

  async startTutorSession(input: {
    context: Record<string, unknown>;
    mode: ExplanationMode;
  }, requestId: string): Promise<StartTutorSessionResponse> {
    return this.post('/_internal/v1/ai/chat/sessions', input, requestId, startTutorSessionResponseSchema);
  }

  async sendTutorMessage(
    sessionId: string,
    input: { context: Record<string, unknown>; message: string },
    requestId: string,
  ): Promise<TutorMessageResponse> {
    return this.post(
      `/_internal/v1/ai/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
      input,
      requestId,
      tutorMessageResponseSchema,
    );
  }

  async setTutorMode(
    sessionId: string,
    input: { context: Record<string, unknown>; mode: ExplanationMode },
    requestId: string,
  ): Promise<SetTutorModeResponse> {
    return this.put(
      `/_internal/v1/ai/chat/sessions/${encodeURIComponent(sessionId)}/mode`,
      input,
      requestId,
      setTutorModeResponseSchema,
    );
  }

  async summarizeLecture(input: { context: Record<string, unknown> }, requestId: string): Promise<LectureSummaryResponse> {
    return this.post('/_internal/v1/ai/learning-tools/lectures/summary', input, requestId, lectureSummaryResponseSchema);
  }

  async generateFlashcards(
    input: { context: Record<string, unknown>; card_count: number },
    requestId: string,
  ): Promise<FlashcardResponse> {
    return this.post('/_internal/v1/ai/learning-tools/modules/flashcards', input, requestId, flashcardResponseSchema);
  }

  async generateQuizDraft(
    input: { context: Record<string, unknown>; question_count: number },
    requestId: string,
  ): Promise<QuizDraftResponse> {
    return this.post('/_internal/v1/ai/learning-tools/lectures/quiz-drafts', input, requestId, quizDraftResponseSchema);
  }

  async transcribeLecture(
    input: {
      context: {
        tenant_id: string;
        user_id: string;
        role: 'instructor' | 'admin';
        course_id: string;
        module_id: string;
        lecture_id: string;
        request_id: string;
      };
      audio_wav_base64: string;
      source_classification: 'synthetic';
      gemini_free_data_boundary_verified: true;
      source_title: string;
    },
    requestId: string,
  ): Promise<LectureTranscriptionResponse> {
    if (input.context.request_id !== requestId) {
      throw new AppError(503, 'AI_SERVICE_INVALID_RESPONSE', 'The AI service returned an invalid response.');
    }

    const response = await this.post(
      '/_internal/v1/ai/ingestion/lectures/transcriptions',
      input,
      requestId,
      lectureTranscriptionResponseSchema,
      { timeoutMs: MAX_TRANSCRIPTION_TIMEOUT_MS, maxResponseBytes: MAX_TRANSCRIPTION_RESPONSE_BYTES },
    );

    if (
      response.tenant_id !== input.context.tenant_id
      || response.course_id !== input.context.course_id
      || response.module_id !== input.context.module_id
      || response.lecture_id !== input.context.lecture_id
      || response.source_title !== input.source_title
      || response.source_classification !== input.source_classification
    ) {
      throw new AppError(503, 'AI_SERVICE_INVALID_RESPONSE', 'The AI service returned an invalid response.');
    }

    return response;
  }

  async prepareIngestion(
    input: {
      file_name: string;
      source_bytes_base64: string;
      provenance: {
        tenant_id: string;
        course_id: string;
        module_id: string;
        lecture_id: string;
        source_type: 'lecture_transcript';
        classification: 'synthetic';
        source_title: string;
      };
    },
    requestId: string,
  ): Promise<PreparedIngestionResponse> {
    return this.post('/_internal/v1/ai/ingestion/prepare', input, requestId, preparedIngestionResponseSchema);
  }

  async getModuleMastery(
    input: { context: Record<string, unknown> },
    requestId: string,
  ): Promise<ModuleMasteryResponse> {
    return this.post('/_internal/v1/ai/adaptation/module-mastery', input, requestId, moduleMasteryResponseSchema);
  }

  async getEmbeddingRecommendations(
    input: { context: Record<string, unknown>; top_k: number },
    requestId: string,
  ): Promise<EmbeddingRecommendationsResponse> {
    return this.post('/_internal/v1/ai/adaptation/embedding-recommendations', input, requestId, embeddingRecommendationsResponseSchema);
  }

  private async post<T>(
    path: string, body: unknown, requestId: string, schema: z.ZodType<T>, options: AiServiceRequestOptions = {},
  ): Promise<T> {
    return this.request(path, 'POST', body, requestId, schema, options);
  }

  private async put<T>(path: string, body: unknown, requestId: string, schema: z.ZodType<T>): Promise<T> {
    return this.request(path, 'PUT', body, requestId, schema);
  }

  private async readBoundedResponse(response: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) return '';

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new AppError(503, 'AI_SERVICE_INVALID_RESPONSE', 'The AI service returned an invalid response.');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new AppError(503, 'AI_SERVICE_INVALID_RESPONSE', 'The AI service returned an invalid response.');
    }
  }

  private async request<T>(
    path: string,
    method: 'POST' | 'PUT',
    body: unknown,
    requestId: string,
    schema: z.ZodType<T>,
    options: AiServiceRequestOptions = {},
  ): Promise<T> {
    if (!this.baseUrl || !this.internalToken || this.internalToken.length < 32) {
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'The AI service is not configured safely.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? this.timeoutMs);

    try {
      const response = await this.fetcher(new URL(path, `${this.baseUrl.replace(/\/+$/, '')}/`), {
        method,
        headers: {
          'content-type': 'application/json',
          'x-internal-service-token': this.internalToken,
          'x-request-id': requestId,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: 'no-store',
      });

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        const status = response.status;
        if (status === 400 || status === 422) {
          throw new AppError(400, 'AI_REQUEST_REJECTED', 'The AI request could not be processed.');
        }
        if (status === 403) {
          throw new AppError(403, 'AI_ACCESS_DENIED', 'The AI operation is not permitted for this resource.');
        }
        if (status === 404) {
          throw new AppError(404, 'AI_RESOURCE_NOT_FOUND', 'The requested AI resource or source material was not found.');
        }
        if (status === 409) {
          throw new AppError(409, 'AI_REQUEST_CONFLICT', 'The AI request conflicts with an existing operation.');
        }
        if (status === 429) {
          throw new AppError(429, 'AI_QUOTA_LIMIT', 'The AI service quota safety limit has been reached.');
        }
        throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'The AI service is temporarily unavailable.');
      }

      const text = await this.readBoundedResponse(response, options.maxResponseBytes ?? MAX_RESPONSE_BYTES);

      let payload: unknown;
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        throw new AppError(503, 'AI_SERVICE_INVALID_RESPONSE', 'The AI service returned an invalid response.');
      }

      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        throw new AppError(503, 'AI_SERVICE_INVALID_RESPONSE', 'The AI service returned an invalid response.');
      }

      return parsed.data;
    } catch (error) {
      if (error instanceof AppError) throw error;
      const timedOut = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      throw new AppError(
        503,
        timedOut ? 'AI_SERVICE_TIMEOUT' : 'AI_SERVICE_UNAVAILABLE',
        timedOut ? 'The AI service took too long to respond.' : 'The AI service is temporarily unavailable.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

}

export const aiServiceClient = new AiServiceClient({
  baseUrl: env.AI_SERVICE_URL,
  ...(env.AI_INTERNAL_SERVICE_TOKEN !== undefined
    ? { internalToken: env.AI_INTERNAL_SERVICE_TOKEN }
    : {}),
  timeoutMs: env.AI_SERVICE_TIMEOUT_MS,
});

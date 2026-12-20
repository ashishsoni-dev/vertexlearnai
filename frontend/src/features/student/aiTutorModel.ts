import type { AiTutorCitationRecord, AiTutorMode } from '../../services/api/aiTutorApi';

export const AI_TUTOR_MODES: AiTutorMode[] = ['beginner', 'intermediate', 'advanced'];

export function formatAiTutorMode(mode: AiTutorMode): string {
  return mode.charAt(0).toLocaleUpperCase() + mode.slice(1);
}

export function isAiTutorMode(value: unknown): value is AiTutorMode {
  return typeof value === 'string' && AI_TUTOR_MODES.includes(value as AiTutorMode);
}

export function formatAiTutorDate(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);
}

export function formatAiTutorTime(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(timestamp);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseAiTutorCitations(value: unknown): AiTutorCitationRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const { chunk_id: chunkId, lecture_id: lectureId, lecture_title: lectureTitle } = item;
    if (typeof chunkId !== 'string' || typeof lectureId !== 'string' || typeof lectureTitle !== 'string' || !lectureTitle.trim()) {
      return [];
    }
    const timestamp = item.timestamp_seconds;
    const page = item.page_number;
    return [{
      chunk_id: chunkId,
      lecture_id: lectureId,
      lecture_title: lectureTitle,
      timestamp_seconds: typeof timestamp === 'number' && Number.isSafeInteger(timestamp) && timestamp >= 0 ? timestamp : null,
      page_number: typeof page === 'number' && Number.isSafeInteger(page) && page > 0 ? page : null,
    }];
  });
}

export function formatAiTutorSourceLocation(source: AiTutorCitationRecord): string | null {
  if (source.page_number !== null && source.page_number !== undefined) return `Page ${source.page_number}`;
  if (source.timestamp_seconds !== null && source.timestamp_seconds !== undefined) {
    const minutes = Math.floor(source.timestamp_seconds / 60);
    const seconds = source.timestamp_seconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }
  return null;
}

export function makeAiTutorSessionLabel(updatedAt: string, index: number): string {
  const date = formatAiTutorDate(updatedAt);
  return date === 'Date unavailable' ? `Conversation ${index + 1}` : `Conversation · ${date}`;
}

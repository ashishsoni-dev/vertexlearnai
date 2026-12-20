import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  GraduationCap,
  History,
  Layers,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { LearningCompanion } from '../../components/illustrations/LearningCompanion';
import { getApiErrorMessage } from '../../services/api/client';
import {
  aiTutorQueryKeys,
  getAiTutorSession,
  listAiTutorSessions,
  sendAiTutorMessage,
  startAiTutorSession,
  updateAiTutorMode,
  type AiTutorCitationRecord,
  type AiTutorMode,
  type AiTutorStoredMessage,
} from '../../services/api/aiTutorApi';
import { courseQueryKeys, getPublicCourse } from '../../services/api/coursesApi';
import { getMyEnrollments, studentDashboardQueryKeys } from '../../services/api/studentDashboardApi';
import {
  generateAiModuleFlashcards,
  summarizeAiLecture,
  type FlashcardGenerationResponse,
  type LectureSummaryResponse,
} from '../../services/api/aiLearningToolsApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  canGenerateLectureSummary,
  canGenerateModuleFlashcards,
  getFlashcardGenerationMessage,
  getLectureSummaryState,
} from './aiLearningToolsModel';
import {
  formatAiTutorDate,
  formatAiTutorMode,
  formatAiTutorSourceLocation,
  formatAiTutorTime,
  makeAiTutorSessionLabel,
  parseAiTutorCitations,
} from './aiTutorModel';
import '../../styles/ai-tutor.css';
import '../../styles/ai-tutor-design-v1.css';

const MODES: AiTutorMode[] = ['beginner', 'intermediate', 'advanced'];

function ModeDescription({ mode }: { mode: AiTutorMode }) {
  const descriptions: Record<AiTutorMode, string> = {
    beginner: 'Clear explanations with simple steps and familiar examples.',
    intermediate: 'A balanced explanation with concepts and practical detail.',
    advanced: 'More technical depth, assumptions and important edge cases.',
  };
  return <small>{descriptions[mode]}</small>;
}

function CitationList({ courseId, citations }: { courseId: string; citations: AiTutorCitationRecord[] }) {
  if (!citations.length) return null;
  return (
    <div className="ai-message-citations" aria-label="Course sources">
      {citations.map((source) => {
        const location = formatAiTutorSourceLocation(source);
        return (
          <Link
            className="ai-message-citation"
            key={`${source.chunk_id}-${source.lecture_id}`}
            to={`/student/courses/${encodeURIComponent(courseId)}/learn?lesson=${encodeURIComponent(source.lecture_id)}`}
          >
            <span className="ai-citation-icon"><BookOpen size={16} /></span>
            <span className="ai-citation-copy">
              <strong>{source.lecture_title}</strong>
              <small>{location ? `Source location: ${location}` : 'Open cited lecture'}</small>
            </span>
            <ArrowRight size={15} />
          </Link>
        );
      })}
    </div>
  );
}

function ChatMessage({ message, courseId }: { message: AiTutorStoredMessage; courseId: string }) {
  const citations = useMemo(() => parseAiTutorCitations(message.citations), [message.citations]);
  return (
    <article className={`ai-chat-message ai-chat-message-${message.role}`}>
      {message.role === 'assistant'
        ? <span className="ai-message-avatar"><Bot size={20} /></span>
        : <span className="ai-message-avatar ai-message-avatar-user"><UserRound size={18} /></span>}
      <div className="ai-message-content-wrap">
        <div className="ai-message-meta">
          <strong>{message.role === 'assistant' ? 'VertexLearn AI Tutor' : 'You'}</strong>
          {message.role === 'assistant' ? <span className="ai-message-ai-badge">AI TUTOR</span> : null}
          <time>{formatAiTutorTime(message.created_at)}</time>
        </div>
        <div className="ai-message-bubble">
          <p>{message.content}</p>
          {message.role === 'assistant' ? <CitationList courseId={courseId} citations={citations} /> : null}
        </div>
      </div>
    </article>
  );
}

export function AiTutorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const requestedCourseId = searchParams.get('courseId') ?? '';
  const [selectedSession, setSelectedSession] = useState<{ id: string; courseId: string } | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isCourseMenuOpen, setIsCourseMenuOpen] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [selectedLectureId, setSelectedLectureId] = useState('');
  const [newSessionMode, setNewSessionMode] = useState<AiTutorMode>('intermediate');
  const [draft, setDraft] = useState('');
  const [pendingUserMessage, setPendingUserMessage] = useState<AiTutorStoredMessage | null>(null);
  const [actionError, setActionError] = useState('');
  const [responseNotice, setResponseNotice] = useState('');
  const [recommendedMode, setRecommendedMode] = useState<AiTutorMode | null>(null);
  const [lectureSummary, setLectureSummary] = useState<LectureSummaryResponse | null>(null);
  const [flashcardGeneration, setFlashcardGeneration] = useState<FlashcardGenerationResponse | null>(null);
  const [revealedFlashcardIndex, setRevealedFlashcardIndex] = useState<number | null>(null);
  const [learningToolError, setLearningToolError] = useState('');
  const messageListRef = useRef<HTMLDivElement>(null);
  const courseSelectRef = useRef<HTMLDivElement>(null);
  const courseTriggerRef = useRef<HTMLButtonElement>(null);

  const enrollmentsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId),
  });
  const enrollments = enrollmentsQuery.data?.enrollments ?? [];
  const selectedEnrollment = enrollments.find((item) => item.course.id === requestedCourseId) ?? enrollments[0] ?? null;
  const selectedCourseId = selectedEnrollment?.course.id ?? '';
  const selectedCourseTitle = selectedEnrollment?.course.title ?? 'Your enrolled course';

  useEffect(() => {
    if (selectedCourseId && requestedCourseId !== selectedCourseId) {
      setSearchParams({ courseId: selectedCourseId }, { replace: true });
    }
  }, [requestedCourseId, selectedCourseId, setSearchParams]);

  useEffect(() => {
    setSelectedSession(null);
    setSelectedModuleId('');
    setSelectedLectureId('');
    setNewSessionMode('intermediate');
    setPendingUserMessage(null);
    setActionError('');
    setResponseNotice('');
    setRecommendedMode(null);
    setLectureSummary(null);
    setFlashcardGeneration(null);
    setRevealedFlashcardIndex(null);
    setLearningToolError('');
    setDraft('');
  }, [selectedCourseId]);

  const courseQuery = useQuery({
    queryKey: courseQueryKeys.detail(selectedCourseId),
    queryFn: () => getPublicCourse(selectedCourseId),
    enabled: Boolean(selectedCourseId),
  });
  const modules = courseQuery.data?.modules ?? [];
  const selectedModule = modules.find((module) => module.id === selectedModuleId) ?? null;
  const lectures = selectedModule?.lectures ?? [];
  const selectedLecture = lectures.find((lecture) => lecture.id === selectedLectureId) ?? null;

  const sessionsQuery = useQuery({
    queryKey: aiTutorQueryKeys.sessions(userId, selectedCourseId),
    queryFn: () => listAiTutorSessions(selectedCourseId),
    enabled: Boolean(userId && selectedCourseId),
  });
  const sessions = sessionsQuery.data?.sessions ?? [];
  const activeSessionId = selectedSession?.courseId === selectedCourseId ? selectedSession.id : sessions[0]?.id ?? null;
  const activeSessionSummary = sessions.find((session) => session.id === activeSessionId) ?? null;
  const sessionQuery = useQuery({
    queryKey: aiTutorQueryKeys.session(userId, activeSessionId ?? 'none'),
    queryFn: () => getAiTutorSession(activeSessionId as string),
    enabled: Boolean(userId && activeSessionId),
  });
  const activeMode = sessionQuery.data?.session.mode ?? activeSessionSummary?.mode ?? newSessionMode;
  const messages = sessionQuery.data?.messages ?? [];
  const renderedMessages = pendingUserMessage ? [...messages, pendingUserMessage] : messages;

  const createSessionMutation = useMutation({
    mutationFn: ({ courseId, mode }: { courseId: string; mode: AiTutorMode }) => startAiTutorSession(courseId, mode),
    onSuccess: async (_result, variables) => {
      await queryClient.invalidateQueries({ queryKey: aiTutorQueryKeys.sessions(userId, variables.courseId) });
    },
  });
  const sendMessageMutation = useMutation({
    mutationFn: ({ sessionId, message, moduleId, lectureId }: {
      sessionId: string;
      message: string;
      moduleId?: string;
      lectureId?: string;
    }) => sendAiTutorMessage(sessionId, {
      message,
      ...(moduleId ? { module_id: moduleId } : {}),
      ...(lectureId ? { lecture_id: lectureId } : {}),
    }),
  });
  const lectureSummaryMutation = useMutation({
    mutationFn: summarizeAiLecture,
    onMutate: () => {
      setLearningToolError('');
      setLectureSummary(null);
    },
    onSuccess: (result) => setLectureSummary(result),
    onError: (error) => setLearningToolError(getApiErrorMessage(error, 'A lecture summary could not be generated.')),
  });
  const flashcardsMutation = useMutation({
    mutationFn: (moduleId: string) => generateAiModuleFlashcards(moduleId, 10),
    onMutate: () => {
      setLearningToolError('');
      setFlashcardGeneration(null);
      setRevealedFlashcardIndex(null);
    },
    onSuccess: (result) => setFlashcardGeneration(result),
    onError: (error) => setLearningToolError(getApiErrorMessage(error, 'Module flashcards could not be generated.')),
  });

  const updateModeMutation = useMutation({
    mutationFn: ({ sessionId, mode }: { sessionId: string; mode: AiTutorMode }) => updateAiTutorMode(sessionId, mode),
    onSuccess: (result, variables) => {
      queryClient.setQueryData(
        aiTutorQueryKeys.session(userId, variables.sessionId),
        (previous: Awaited<ReturnType<typeof getAiTutorSession>> | undefined) => previous
          ? { ...previous, session: { ...previous.session, mode: result.mode } }
          : previous,
      );
      queryClient.setQueryData(
        aiTutorQueryKeys.sessions(userId, selectedCourseId),
        (previous: Awaited<ReturnType<typeof listAiTutorSessions>> | undefined) => previous
          ? { sessions: previous.sessions.map((session) => session.id === variables.sessionId ? { ...session, mode: result.mode } : session) }
          : previous,
      );
    },
  });

  useEffect(() => {
    setLectureSummary(null);
    setFlashcardGeneration(null);
    setRevealedFlashcardIndex(null);
    setLearningToolError('');
  }, [selectedModuleId, selectedLectureId]);

  useEffect(() => {
    messageListRef.current?.scrollTo({ top: messageListRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, pendingUserMessage, sendMessageMutation.isPending]);

  useEffect(() => {
    if (!isCourseMenuOpen) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (!courseSelectRef.current?.contains(event.target as Node)) setIsCourseMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isCourseMenuOpen]);

  const isSending = sendMessageMutation.isPending || createSessionMutation.isPending;
  const isCourseLoading = enrollmentsQuery.isPending || courseQuery.isPending;
  const hasCourse = Boolean(selectedCourseId);
  const errorMessage = enrollmentsQuery.isError
    ? getApiErrorMessage(enrollmentsQuery.error, 'We could not load your enrolled courses.')
    : courseQuery.isError
      ? getApiErrorMessage(courseQuery.error, 'We could not load this course curriculum.')
      : sessionsQuery.isError
        ? getApiErrorMessage(sessionsQuery.error, 'We could not load your Tutor history.')
        : sessionQuery.isError
          ? getApiErrorMessage(sessionQuery.error, 'We could not load this conversation.')
          : '';

  const handleCreateNewChat = async () => {
    if (!selectedCourseId || isSending) return;
    setActionError('');
    setResponseNotice('');
    setRecommendedMode(null);
    try {
      const result = await createSessionMutation.mutateAsync({ courseId: selectedCourseId, mode: activeMode });
      setSelectedSession({ id: result.session.session_id, courseId: selectedCourseId });
      setNewSessionMode(result.session.mode);
      setPendingUserMessage(null);
      setDraft('');
      setIsHistoryOpen(false);
    } catch (error) {
      setActionError(getApiErrorMessage(error, 'A new Tutor conversation could not be created.'));
    }
  };

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !selectedCourseId || isSending) return;

    setActionError('');
    setResponseNotice('');
    setRecommendedMode(null);
    setDraft('');
    setPendingUserMessage({
      id: `pending-${Date.now()}`,
      role: 'user',
      content: message,
      citations: [],
      created_at: new Date().toISOString(),
    });

    try {
      let targetSessionId = activeSessionId;
      if (!targetSessionId) {
        const created = await createSessionMutation.mutateAsync({ courseId: selectedCourseId, mode: newSessionMode });
        targetSessionId = created.session.session_id;
        setSelectedSession({ id: targetSessionId, courseId: selectedCourseId });
        setNewSessionMode(created.session.mode);
      }
      const response = await sendMessageMutation.mutateAsync({
        sessionId: targetSessionId,
        message,
        ...(selectedModule ? { moduleId: selectedModule.id } : {}),
        ...(selectedLecture ? { lectureId: selectedLecture.id } : {}),
      });
      if (response.no_context) {
        setResponseNotice('The Tutor could not find matching indexed course material for this question. Try selecting a specific module or lecture, or ask about a different topic.');
      }
      setRecommendedMode(response.recommended_mode ?? null);
      await queryClient.invalidateQueries({ queryKey: aiTutorQueryKeys.session(userId, targetSessionId) });
      await queryClient.invalidateQueries({ queryKey: aiTutorQueryKeys.sessions(userId, selectedCourseId) });
      setPendingUserMessage(null);
    } catch (error) {
      setPendingUserMessage(null);
      setDraft(message);
      setActionError(getApiErrorMessage(error, 'Your message could not be sent. Please try again.'));
    }
  };

  const handleModeChange = async (mode: AiTutorMode) => {
    setActionError('');
    if (!activeSessionId) {
      setNewSessionMode(mode);
      return;
    }
    try {
      await updateModeMutation.mutateAsync({ sessionId: activeSessionId, mode });
    } catch (error) {
      setActionError(getApiErrorMessage(error, 'The explanation mode could not be changed.'));
    }
  };

  const handleCourseSelect = (courseId: string) => {
    setSearchParams({ courseId }, { replace: true });
    setIsCourseMenuOpen(false);
    setIsHistoryOpen(false);
  };

  const chooseSession = (sessionId: string) => {
    setSelectedSession({ id: sessionId, courseId: selectedCourseId });
    setIsHistoryOpen(false);
    setPendingUserMessage(null);
    setActionError('');
    setResponseNotice('');
    setRecommendedMode(null);
  };


  if (enrollmentsQuery.isPending) {
    return <TutorPageState title="Loading your courses" message="Checking your current account enrollments before opening the Tutor." />;
  }

  if (enrollmentsQuery.isError) {
    return <TutorPageState title="Your courses could not be loaded" message={errorMessage} onRetry={() => void enrollmentsQuery.refetch()} />;
  }

  if (!enrollments.length) {
    return <TutorPageState title="Enroll in a course to use the Tutor" message="The AI Tutor is available for courses attached to your account. Enroll in an available course to begin." />;
  }

  return (
    <div className="screen-page ai-tutor-page">
      <section className="ai-tutor-hero">
        <div className="ai-tutor-hero-copy">
          <p className="eyebrow"><Sparkles size={14} /> YOUR COURSE-AWARE STUDY COMPANION</p>
          <h1>AI Tutor</h1>
          <p>Ask questions about your enrolled course and review answers grounded in available course material.</p>
          <span className="ai-tutor-demo-pill ai-tutor-live-pill"><span /> Express-connected · Private AI service</span>
        </div>
        <div className="ai-tutor-hero-art" aria-hidden="true">
          <span className="ai-tutor-art-orbit ai-tutor-art-orbit-one" />
          <span className="ai-tutor-art-orbit ai-tutor-art-orbit-two" />
          <span className="ai-tutor-art-spark ai-tutor-art-spark-one"><Sparkles size={23} /></span>
          <span className="ai-tutor-art-spark ai-tutor-art-spark-two"><BookOpen size={20} /></span>
          <LearningCompanion size={110} className="ai-tutor-hero-companion" />
          <div className="ai-tutor-art-caption"><Sparkles size={13} /> Learn with clarity</div>
        </div>
      </section>

      <div className="ai-tutor-live-notice" role="note">
        <Sparkles size={15} />
        <span>Messages are sent through the authenticated LMS API. Responses may be unavailable while the private AI service or its safety controls are disabled. The Tutor does not use demo replies.</span>
      </div>

      <div className="ai-tutor-layout">
        <section className="ai-chat-panel" aria-label="AI Tutor conversation">
          <header className="ai-chat-header">
            <div className="ai-chat-header-identity">
              <span className="ai-chat-avatar"><Bot size={21} /></span>
              <div>
                <h2>Course conversation</h2>
                <p><span className="ai-chat-online-dot" /> {isSending ? 'Tutor is responding' : 'Connected to your LMS account'}</p>
              </div>
            </div>
            <div className="ai-chat-header-actions">
              <button
                type="button"
                className={`ai-tutor-history-toggle${isHistoryOpen ? ' is-active' : ''}`}
                onClick={() => setIsHistoryOpen((open) => !open)}
                aria-expanded={isHistoryOpen}
                aria-controls="ai-tutor-chat-history"
                disabled={sessionsQuery.isPending || sessionsQuery.isError}
              >
                <History size={15} /> History <span>{sessions.length}</span>
              </button>
              <button type="button" className="ai-tutor-new-chat" onClick={() => void handleCreateNewChat()} disabled={!hasCourse || isSending || isCourseLoading}>
                <Plus size={16} /> New chat
              </button>
            </div>
          </header>

          <div className="ai-chat-context-line">
            <BookOpen size={15} />
            <span>Course <strong>{selectedCourseTitle}</strong></span>
            {selectedModule ? <><span className="ai-chat-context-divider">·</span><span>{selectedModule.title}</span></> : null}
            {selectedLecture ? <><span className="ai-chat-context-divider">·</span><span>{selectedLecture.title}</span></> : null}
          </div>

          {isHistoryOpen ? (
            <section className="ai-chat-history-panel" id="ai-tutor-chat-history" aria-label="Saved Tutor history">
              <div className="ai-chat-history-heading">
                <div><strong>Saved conversations</strong><small>Only sessions from this course and your account are shown.</small></div>
                <button type="button" onClick={() => setIsHistoryOpen(false)} aria-label="Close history">×</button>
              </div>
              {sessionsQuery.isPending ? <p className="ai-chat-history-note">Loading saved conversations…</p> : null}
              {sessionsQuery.isError ? <p className="ai-chat-history-note" role="alert">{getApiErrorMessage(sessionsQuery.error, 'History could not be loaded.')}</p> : null}
              {!sessionsQuery.isPending && !sessionsQuery.isError && !sessions.length ? <p className="ai-chat-history-note">No saved conversations for this course yet.</p> : null}
              <div className="ai-chat-history-list">
                {sessions.map((session, index) => (
                  <button
                    type="button"
                    className={`ai-chat-history-item${session.id === activeSessionId ? ' is-active' : ''}`}
                    key={session.id}
                    onClick={() => chooseSession(session.id)}
                  >
                    <span className="ai-chat-history-icon"><MessageCircle size={15} /></span>
                    <span className="ai-chat-history-copy"><strong>{makeAiTutorSessionLabel(session.updated_at, index)}</strong><small>{formatAiTutorMode(session.mode)} · {formatAiTutorDate(session.created_at)}</small></span>
                    {session.id === activeSessionId ? <span className="ai-chat-history-current">CURRENT</span> : null}
                  </button>
                ))}
              </div>
              <p className="ai-chat-history-note">Conversation history is loaded from the LMS database; the browser does not store chat transcripts.</p>
            </section>
          ) : null}

          <div className="ai-chat-messages" ref={messageListRef} aria-live="polite" aria-relevant="additions text">
            {sessionQuery.isPending && activeSessionId ? <p className="ai-tutor-state">Loading this conversation…</p> : null}
            {sessionQuery.isError ? (
              <div className="ai-tutor-state" role="alert"><p>{getApiErrorMessage(sessionQuery.error, 'This conversation could not be loaded.')}</p><button type="button" onClick={() => void sessionQuery.refetch()}>Retry <RefreshCw size={14} /></button></div>
            ) : null}
            {!sessionQuery.isPending && !sessionQuery.isError && !renderedMessages.length ? (
              <div className="ai-chat-empty-state">
                <span><Sparkles size={25} /></span>
                <h3>What would you like to understand?</h3>
                <p>Ask a question about this course. Choose a module or lecture to narrow the source context.</p>
              </div>
            ) : null}
            {renderedMessages.map((message) => <ChatMessage key={message.id} message={message} courseId={selectedCourseId} />)}
            {isSending ? (
              <div className="ai-chat-typing" role="status" aria-label="Tutor is preparing a response">
                <span className="ai-message-avatar"><Bot size={20} /></span>
                <div><strong>VertexLearn AI Tutor</strong><span className="ai-typing-dots"><i /><i /><i /></span></div>
              </div>
            ) : null}
          </div>

          {responseNotice ? <p className="ai-tutor-response-notice" role="status">{responseNotice}</p> : null}
          {recommendedMode ? (
            <p className="ai-tutor-advisory" role="note">Suggested explanation depth: <strong>{formatAiTutorMode(recommendedMode)}</strong>. This is advisory; your selected mode is unchanged.</p>
          ) : null}
          {actionError ? <p className="ai-tutor-error" role="alert">{actionError}</p> : null}

          <form className="ai-chat-composer" onSubmit={(event) => void handleSend(event)}>
            <label className="sr-only" htmlFor="ai-tutor-message">Ask a question about your course</label>
            <textarea
              id="ai-tutor-message"
              rows={2}
              maxLength={4000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="Ask about a concept, lesson or example…"
              disabled={isSending || isCourseLoading || !hasCourse}
            />
            <div className="ai-chat-composer-footer">
              <span>Enter to send · Shift + Enter for a new line · 4,000 characters maximum</span>
              <button type="submit" className="ai-chat-send-button" disabled={!draft.trim() || isSending || !hasCourse || isCourseLoading} aria-label="Send message">
                <Send size={19} />
              </button>
            </div>
          </form>
        </section>

        <aside className="ai-tutor-sidebar" aria-label="AI Tutor settings and context">
          <section className="ai-tutor-side-card ai-tutor-context-card">
            <div className="ai-tutor-side-heading"><BookOpen size={19} /><h2>Current context</h2><span>ENROLLED COURSE</span></div>
            <div className="ai-tutor-course-select" ref={courseSelectRef}>
              <button
                type="button"
                className={`ai-tutor-course-select-trigger${isCourseMenuOpen ? ' is-open' : ''}`}
                ref={courseTriggerRef}
                onClick={() => setIsCourseMenuOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={isCourseMenuOpen}
                aria-controls="ai-tutor-course-options"
              >
                <span className="ai-course-symbol"><GraduationCap size={22} /></span>
                <span className="ai-course-select-copy"><strong>{selectedCourseTitle}</strong><small>{selectedEnrollment?.course.category?.trim() || 'Course category not specified'}</small></span>
                <ChevronDown className={isCourseMenuOpen ? 'is-rotated' : ''} size={17} />
              </button>
              {isCourseMenuOpen ? (
                <div className="ai-tutor-course-menu" id="ai-tutor-course-options" role="listbox" aria-label="Your enrolled courses">
                  {enrollments.map((enrollment) => {
                    const isSelected = enrollment.course.id === selectedCourseId;
                    return (
                      <button
                        type="button"
                        className={`ai-tutor-course-option${isSelected ? ' is-selected' : ''}`}
                        key={enrollment.course.id}
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleCourseSelect(enrollment.course.id)}
                      >
                        <span><strong>{enrollment.course.title}</strong><small>{enrollment.course.category?.trim() || 'Uncategorized'}</small></span>
                        {isSelected ? <Check size={16} /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
            {courseQuery.isPending ? <p className="ai-tutor-context-lesson">Loading course curriculum…</p> : null}
            {courseQuery.isError ? <p className="ai-tutor-context-lesson" role="alert">{getApiErrorMessage(courseQuery.error, 'Course curriculum unavailable.')}</p> : null}
            {!courseQuery.isPending && !courseQuery.isError ? (
              <div className="ai-tutor-scope-selects">
                <label>Module
                  <select value={selectedModule?.id ?? ''} onChange={(event) => { setSelectedModuleId(event.target.value); setSelectedLectureId(''); }}>
                    <option value="">Whole course</option>
                    {modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}
                  </select>
                </label>
                <label>Lecture
                  <select value={selectedLecture?.id ?? ''} onChange={(event) => setSelectedLectureId(event.target.value)} disabled={!selectedModule || !lectures.length}>
                    <option value="">Entire module</option>
                    {lectures.map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.title}</option>)}
                  </select>
                </label>
              </div>
            ) : null}
            <p className="ai-tutor-context-lesson">The server rechecks course enrollment and verifies the selected module and lecture IDs before sending context to the private AI service.</p>
          </section>

          <section className="ai-tutor-side-card ai-tutor-learning-tools-card">
            <div className="ai-tutor-side-heading"><Sparkles size={19} /><h2>AI study tools</h2></div>
            <p className="ai-tutor-context-lesson">Tools use indexed course transcripts. The server verifies your course access and selected resource before processing.</p>
            <div className="ai-learning-tool-actions">
              <button
                type="button"
                onClick={() => selectedLecture && lectureSummaryMutation.mutate(selectedLecture.id)}
                disabled={!canGenerateLectureSummary(selectedLecture?.id ?? '') || lectureSummaryMutation.isPending || isCourseLoading}
              >
                {lectureSummaryMutation.isPending ? 'Summarising…' : 'Summarise selected lecture'}
              </button>
              <button
                type="button"
                onClick={() => selectedModule && flashcardsMutation.mutate(selectedModule.id)}
                disabled={!canGenerateModuleFlashcards(selectedModule?.id ?? '') || flashcardsMutation.isPending || isCourseLoading}
              >
                {flashcardsMutation.isPending ? 'Generating…' : 'Generate 10 module flashcards'}
              </button>
            </div>
            {!selectedLecture ? <p className="ai-tutor-context-lesson">Select a module and lecture above to request a lecture summary.</p> : null}
            {learningToolError ? <p className="ai-learning-tool-error" role="alert">{learningToolError}</p> : null}
            {lectureSummary ? (() => {
              const presentation = getLectureSummaryState(lectureSummary);
              return (
                <div className="ai-learning-tool-result" aria-live="polite">
                  <strong>{presentation.title}</strong>
                  <p>{presentation.message}</p>
                  {presentation.showKeyPoints ? <ul>{lectureSummary.key_points.map((point, index) => <li key={`${lectureSummary.lecture_id}-${index}`}>{point}</li>)}</ul> : null}
                  {lectureSummary.citations.length ? <CitationList courseId={selectedCourseId} citations={lectureSummary.citations} /> : null}
                </div>
              );
            })() : null}
            {flashcardGeneration ? (
              <div className="ai-learning-tool-result" aria-live="polite">
                <strong>Module flashcards</strong>
                <p>{getFlashcardGenerationMessage(flashcardGeneration)}</p>
                <div className="ai-learning-flashcards">
                  {flashcardGeneration.cards.map((card, index) => (
                    <button
                      type="button"
                      className="ai-learning-flashcard"
                      key={`${flashcardGeneration.generation_id}-${index}`}
                      onClick={() => setRevealedFlashcardIndex((current) => current === index ? null : index)}
                      aria-expanded={revealedFlashcardIndex === index}
                    >
                      <span>{card.question}</span>
                      {revealedFlashcardIndex === index ? <span className="ai-learning-flashcard-answer">{card.answer}</span> : <small>Reveal answer</small>}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <p className="ai-tutor-context-lesson">Study-plan generation from real learner history remains disabled under FR-A4. These tools do not publish quizzes or alter mastery scores.</p>
          </section>

          <section className="ai-tutor-side-card">
            <div className="ai-tutor-side-heading"><Sparkles size={19} /><h2>Explanation mode</h2></div>
            <div className="ai-tutor-mode-list" role="group" aria-label="Choose explanation depth">
              {MODES.map((mode, index) => (
                <button
                  type="button"
                  className={`ai-tutor-mode-option${activeMode === mode ? ' is-selected' : ''}`}
                  key={mode}
                  onClick={() => void handleModeChange(mode)}
                  aria-pressed={activeMode === mode}
                  disabled={updateModeMutation.isPending || createSessionMutation.isPending || sessionQuery.isPending}
                >
                  <span className="ai-tutor-mode-icon">{index === 0 ? <BookOpen size={19} /> : index === 1 ? <Layers size={19} /> : <GraduationCap size={19} />}</span>
                  <span><strong>{formatAiTutorMode(mode)}</strong><ModeDescription mode={mode} /></span>
                  <span className="ai-tutor-mode-check">{activeMode === mode ? <Check size={14} /> : null}</span>
                </button>
              ))}
            </div>
            <p className="ai-tutor-context-lesson">Mode is saved to the active server session. A mastery-based suggestion, when returned, never changes it automatically.</p>
          </section>

          <section className="ai-tutor-side-card ai-tutor-suggestions-card">
            <div className="ai-tutor-side-heading"><MessageCircle size={18} /><h2>How to get a useful answer</h2></div>
            <div className="ai-tutor-suggestions-list">
              {[
                'Explain this concept in a simple example.',
                'Compare the key ideas in this module.',
                'What common mistake should I watch for?',
              ].map((prompt) => (
                <button type="button" key={prompt} onClick={() => setDraft(prompt)} disabled={isSending || !hasCourse}>
                  <span>{prompt}</span><ArrowRight size={15} />
                </button>
              ))}
            </div>
            <p className="ai-tutor-context-lesson">Citations appear only when the retrieval service returns verified course sources. If matching material is unavailable, the Tutor reports that state instead of inventing a citation.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function TutorPageState({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return (
    <div className="screen-page ai-tutor-page">
      <section className="ai-tutor-hero">
        <div className="ai-tutor-hero-copy">
          <p className="eyebrow"><Sparkles size={14} /> YOUR COURSE-AWARE STUDY COMPANION</p>
          <h1>AI Tutor</h1>
          <p>Ask questions about your enrolled course and review answers grounded in available course material.</p>
        </div>
        <div className="ai-tutor-hero-art" aria-hidden="true"><LearningCompanion size={100} className="ai-tutor-hero-companion" /></div>
      </section>
      <div className="ai-tutor-state" role={onRetry ? 'alert' : 'status'}>
        <h2>{title}</h2>
        <p>{message}</p>
        {onRetry ? <button type="button" onClick={onRetry}>Try again <RefreshCw size={14} /></button> : null}
        <Link to="/student/courses">Open My Courses <ArrowRight size={15} /></Link>
      </div>
    </div>
  );
}

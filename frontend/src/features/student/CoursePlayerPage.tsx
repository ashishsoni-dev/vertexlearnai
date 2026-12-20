import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Film,
  Info,
  ListChecks,
  NotebookPen,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Lightbulb,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  getAiEmbeddingRecommendations,
  getAiModuleMastery,
} from '../../services/api/aiAdaptationApi';
import {
  getEmbeddingRecommendationsMessage,
  getModuleMasteryPresentation,
} from './aiAdaptationModel';
import { courseQueryKeys, getPublicCourse, type PublicCourseModule } from '../../services/api/coursesApi';
import {
  getMyEnrollments,
  studentDashboardQueryKeys,
  type StudentEnrollment,
} from '../../services/api/studentDashboardApi';
import {
  createMyLectureBookmark,
  createMyLectureNote,
  getMyLearningBookmarks,
  getMyLearningNotes,
  studentLearningQueryKeys,
  updateMyLectureProgress,
} from '../../services/api/studentLearningApi';
import { useAuthStore } from '../../store/useAuthStore';
import { formatLearningTimestamp, normalizeLearningTimestampSeconds } from './studentLearningCenterModel';
import {
  flattenStudentCourseLectures,
  formatCourseDuration,
  formatLectureDuration,
  getCompletedLectureIds,
  getSavedLecturePosition,
  getStudentPlayerInitialLectureId,
  normalizeStudentCourseProgress,
  type StudentPlayerLecture,
} from './studentCoursePlayerModel';
import '../../styles/course-player.css';
import '../../styles/course-announcements.css';
import '../../styles/student-course-experience-design-v1.css';
import '../../styles/student-visual-contrast-refinement.css';
import '../../styles/student-course-player-readable-contrast-v3.css';

type PlayerTab = 'overview' | 'notes' | 'resources';

function CoursePlayerLoading() {
  return (
    <div className="screen-page course-player-page">
      <div className="course-player-loading">
        <span><BookOpen size={23} /></span>
        <h1>Preparing your course</h1>
        <p>Loading your course curriculum and saved learning progress.</p>
        <div className="course-player-loading-bar"><i /></div>
      </div>
    </div>
  );
}

function CoursePlayerState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="screen-page course-player-page">
      <div className="course-player-state-card" role={onRetry ? 'alert' : 'status'}>
        <span><Info size={23} /></span>
        <h1>{title}</h1>
        <p>{message}</p>
        {onRetry ? (
          <button type="button" className="course-player-primary-button" onClick={onRetry}>
            Try again <RefreshCw size={15} />
          </button>
        ) : null}
        <Link to="/student/courses" className="course-player-primary-button">
          <ArrowLeft size={16} /> Back to My Courses
        </Link>
      </div>
    </div>
  );
}

function EnrollmentRequired({ courseId, paid }: { courseId: string; paid: boolean }) {
  return (
    <div className="screen-page course-player-page">
      <div className="course-player-state-card">
        <span><BookOpen size={23} /></span>
        <h1>Enroll to access this course</h1>
        <p>
          {paid
            ? 'This course requires payment. Paid-course enrollment is not available, so lesson access is currently blocked.'
            : 'This course is not in your enrollments yet. Enroll from the public course page before opening its lessons.'}
        </p>
        <Link to={`/courses/${encodeURIComponent(courseId)}`} className="course-player-primary-button">
          View course details <ArrowRight size={16} />
        </Link>
        <Link to="/student/courses" className="course-player-back-link">Back to My Courses</Link>
      </div>
    </div>
  );
}

export function CoursePlayerPage() {
  const { courseId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const userId = useAuthStore((state) => state.user?.id ?? '');

  const courseQuery = useQuery({
    queryKey: courseQueryKeys.detail(courseId),
    queryFn: () => getPublicCourse(courseId),
    enabled: Boolean(courseId),
    staleTime: 5 * 60 * 1000,
  });
  const enrollmentsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId),
    staleTime: 30_000,
  });

  if (!userId) {
    return <CoursePlayerState title="Your session is unavailable" message="Sign in with a Student account to open your enrolled courses." />;
  }
  if (courseQuery.isPending || enrollmentsQuery.isPending) return <CoursePlayerLoading />;
  if (courseQuery.isError) {
    return (
      <CoursePlayerState
        title="Course couldn't load"
        message={getApiErrorMessage(courseQuery.error, 'The course details could not be loaded.')}
        onRetry={() => void courseQuery.refetch()}
      />
    );
  }
  if (enrollmentsQuery.isError) {
    return (
      <CoursePlayerState
        title="Your enrollments couldn't load"
        message={getApiErrorMessage(enrollmentsQuery.error, 'We could not verify your course enrollment.')}
        onRetry={() => void enrollmentsQuery.refetch()}
      />
    );
  }
  if (!courseQuery.data) {
    return <CoursePlayerState title="Course not found" message="This course is not available in the published catalogue." />;
  }

  const course = courseQuery.data.course;
  const enrollment = enrollmentsQuery.data.enrollments.find((item) => item.course.id === course.id);
  if (!enrollment) return <EnrollmentRequired courseId={course.id} paid={course.price > 0} />;

  return (
    <CoursePlayerExperience
      courseId={course.id}
      courseTitle={course.title}
      courseDescription={course.description}
      instructorName={course.instructor_name}
      modules={courseQuery.data.modules}
      enrollment={enrollment}
      userId={userId}
      requestedLectureId={searchParams.get('lesson')}
      requestedTab={searchParams.get('tab')}
    />
  );
}

function CoursePlayerExperience({
  courseId,
  courseTitle,
  courseDescription,
  instructorName,
  modules,
  enrollment,
  userId,
  requestedLectureId,
  requestedTab,
}: {
  courseId: string;
  courseTitle: string;
  courseDescription: string | null;
  instructorName: string;
  modules: PublicCourseModule[];
  enrollment: StudentEnrollment;
  userId: string;
  requestedLectureId: string | null;
  requestedTab: string | null;
}) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const lectures = useMemo(() => flattenStudentCourseLectures(modules), [modules]);
  const [activeLectureId, setActiveLectureId] = useState(() => getStudentPlayerInitialLectureId(lectures, enrollment, requestedLectureId));
  const [expandedModules, setExpandedModules] = useState<Set<string>>(() => {
    const initial = lectures.find((item) => item.id === getStudentPlayerInitialLectureId(lectures, enrollment, requestedLectureId));
    return new Set(initial ? [initial.moduleId] : []);
  });
  const [activeTab, setActiveTab] = useState<PlayerTab>(
    requestedTab === 'notes' || requestedTab === 'resources' ? requestedTab : 'overview',
  );
  const [noteDraft, setNoteDraft] = useState('');
  const [timestampInput, setTimestampInput] = useState('0');
  const [formMessage, setFormMessage] = useState('');

  useEffect(() => {
    if (lectures.some((lecture) => lecture.id === activeLectureId)) return;
    const nextId = getStudentPlayerInitialLectureId(lectures, enrollment, requestedLectureId);
    setActiveLectureId(nextId);
  }, [activeLectureId, enrollment, lectures, requestedLectureId]);

  const notesQuery = useQuery({
    queryKey: studentLearningQueryKeys.notes(userId),
    queryFn: getMyLearningNotes,
    enabled: Boolean(userId),
  });
  const bookmarksQuery = useQuery({
    queryKey: studentLearningQueryKeys.bookmarks(userId),
    queryFn: getMyLearningBookmarks,
    enabled: Boolean(userId),
  });

  const activeLecture = lectures.find((lecture) => lecture.id === activeLectureId) ?? lectures[0];
  const completedLectureIds = useMemo(() => getCompletedLectureIds(enrollment), [enrollment]);
  const activeProgress = enrollment.lecture_progress.find((item) => item.lecture_id === activeLecture?.id);
  const savedSeconds = activeLecture
    ? getSavedLecturePosition(enrollment, activeLecture.id, activeLecture.duration_seconds)
    : 0;
  const courseProgress = normalizeStudentCourseProgress(enrollment.progress.percent);
  const activeNotes = (notesQuery.data?.notes ?? []).filter((note) => note.lecture_id === activeLecture?.id);
  const activeBookmarks = (bookmarksQuery.data?.bookmarks ?? []).filter((bookmark) => bookmark.lecture_id === activeLecture?.id);
  const previousLecture = activeLecture ? lectures[activeLecture.globalIndex - 1] : undefined;
  const nextLecture = activeLecture ? lectures[activeLecture.globalIndex + 1] : undefined;

  useEffect(() => {
    setTimestampInput(String(savedSeconds));
    setFormMessage('');
  }, [activeLectureId, savedSeconds]);

  const updateProgressMutation = useMutation({
    mutationFn: (lectureId: string) => updateMyLectureProgress(lectureId, { completed: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: studentDashboardQueryKeys.enrollments(userId) });
      setFormMessage('Lesson completion was saved to your account.');
    },
  });

  const createNoteMutation = useMutation({
    mutationFn: (input: { lectureId: string; timestampSeconds: number; content: string }) => createMyLectureNote(
      input.lectureId,
      { timestamp_seconds: input.timestampSeconds, content: input.content },
    ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: studentLearningQueryKeys.notes(userId) });
      setNoteDraft('');
      setFormMessage('Your note has been saved to your account.');
    },
  });

  const createBookmarkMutation = useMutation({
    mutationFn: (input: { lectureId: string; timestampSeconds: number }) => createMyLectureBookmark(
      input.lectureId,
      input.timestampSeconds,
    ),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: studentLearningQueryKeys.bookmarks(userId) });
      setFormMessage(result.created ? 'Your bookmark has been saved to your account.' : 'That timestamp is already bookmarked.');
    },
  });

  // GAP-16: mastery is requested only after an explicit Student action.
  // No event-driven refresh, background schedule or automatic recalculation is added.
  const moduleMasteryMutation = useMutation({ mutationFn: getAiModuleMastery });
  const embeddingRecommendationsMutation = useMutation({ mutationFn: getAiEmbeddingRecommendations });

  function selectLecture(lecture: StudentPlayerLecture) {
    if (lecture.moduleId !== activeLecture?.moduleId) moduleMasteryMutation.reset();
    setActiveLectureId(lecture.id);
    setActiveTab('overview');
    setExpandedModules((current) => new Set(current).add(lecture.moduleId));
    const next = new URLSearchParams(searchParams);
    next.set('lesson', lecture.id);
    next.delete('time');
    next.delete('tab');
    setSearchParams(next, { replace: true });
  }

  function toggleModule(moduleId: string) {
    setExpandedModules((current) => {
      const next = new Set(current);
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  }

  function getTimestampInput(): number | null {
    const parsed = Number(timestampInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setFormMessage('Enter a valid non-negative timestamp in seconds.');
      return null;
    }
    const seconds = normalizeLearningTimestampSeconds(parsed);
    if (activeLecture?.duration_seconds !== null
      && activeLecture?.duration_seconds !== undefined
      && seconds > activeLecture.duration_seconds) {
      setFormMessage('The timestamp cannot exceed this lecture’s duration.');
      return null;
    }
    return seconds;
  }

  function handleCreateNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = noteDraft.trim();
    const timestampSeconds = getTimestampInput();
    if (!activeLecture || !content || timestampSeconds === null) return;
    setFormMessage('');
    createNoteMutation.mutate({ lectureId: activeLecture.id, timestampSeconds, content });
  }

  function handleCreateBookmark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const timestampSeconds = getTimestampInput();
    if (!activeLecture || timestampSeconds === null) return;
    setFormMessage('');
    createBookmarkMutation.mutate({ lectureId: activeLecture.id, timestampSeconds });
  }

  const mutationError = updateProgressMutation.isError
    ? getApiErrorMessage(updateProgressMutation.error, 'Lesson progress could not be saved.')
    : createNoteMutation.isError
      ? getApiErrorMessage(createNoteMutation.error, 'Your note could not be saved.')
      : createBookmarkMutation.isError
        ? getApiErrorMessage(createBookmarkMutation.error, 'Your bookmark could not be saved.')
        : '';

  if (lectures.length === 0 || !activeLecture) {
    return (
      <div className="screen-page course-player-page">
        <div className="course-player-state-card">
          <span><BookOpen size={23} /></span>
          <h1>No published lessons yet</h1>
          <p>This course does not currently contain a published lecture curriculum.</p>
          <Link to="/student/courses" className="course-player-primary-button">Back to My Courses <ArrowRight size={16} /></Link>
        </div>
      </div>
    );
  }

  const currentModuleMastery = moduleMasteryMutation.data?.module_id === activeLecture.moduleId
    && moduleMasteryMutation.data.course_id === courseId
    ? moduleMasteryMutation.data
    : undefined;
  const masteryPresentation = currentModuleMastery ? getModuleMasteryPresentation(currentModuleMastery) : null;
  const currentEmbeddingRecommendations = embeddingRecommendationsMutation.data?.source_course_id === courseId
    ? embeddingRecommendationsMutation.data
    : undefined;

  const tabs: { id: PlayerTab; label: string; icon: typeof BookOpen }[] = [
    { id: 'overview', label: 'Overview', icon: BookOpen },
    { id: 'notes', label: `Notes & bookmarks (${activeNotes.length + activeBookmarks.length})`, icon: NotebookPen },
    { id: 'resources', label: `Resources (${activeLecture.resource_count})`, icon: FileText },
  ];

  return (
    <div className="screen-page course-player-page">
      <header className="course-player-header">
        <div className="course-player-heading-copy">
          <Link to="/student/courses" className="course-player-back-link"><ArrowLeft size={16} /> My courses</Link>
          <p className="course-player-eyebrow"><span /> YOUR LEARNING SPACE</p>
          <h1>{courseTitle}</h1>
          <p className="course-player-subtitle">{courseDescription?.trim() || 'Course description has not been provided.'}</p>
          <small className="course-player-instructor-label">Instructor: {instructorName}</small>
        </div>
        <div className="course-player-header-progress">
          <div className="course-player-header-progress-top"><span>COURSE PROGRESS</span><strong>{courseProgress}%</strong></div>
          <div className="course-player-progress-track" role="progressbar" aria-label="Course progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={courseProgress}>
            <span style={{ width: `${courseProgress}%` }} />
          </div>
          <small>{enrollment.progress.completed_lectures} of {enrollment.progress.total_lectures} lectures completed · Synced with your account</small>
        </div>
      </header>

      <div className="course-player-demo-note" role="note">
        <Info size={15} />
        <span>Course curriculum and completion status are connected to the LMS. Secure video streaming, playback speed and persistent watch-position updates remain gated until the private HLS integration and proof tests in P4-5.</span>
      </div>

      <div className="course-player-layout">
        <main className="course-player-main-column">
          <section className="course-player-video-card course-player-media-card" aria-label="Lesson media status">
            <div className="course-player-video-topline">
              <span><Film size={13} /> LESSON MEDIA</span>
              <span className="course-player-preview-status"><i /> {activeLecture.has_video ? 'PRIVATE MEDIA NOT CONNECTED' : 'NO VIDEO ATTACHED'}</span>
            </div>
            <div className="course-player-video-scene course-player-media-scene">
              <div className="course-player-media-unavailable">
                <span><Film size={36} /></span>
                <strong>{activeLecture.has_video ? 'Secure playback is not available yet' : 'No video is attached to this lecture'}</strong>
                <p>{activeLecture.has_video
                  ? 'The course has a video asset, but protected playback will be enabled only after the private HLS gateway is integrated and verified.'
                  : 'You can review the lecture details and record your completion. Video playback controls are not shown when no video is attached.'}</p>
                {savedSeconds > 0 ? (
                  <small>Saved position on this lecture: {formatLearningTimestamp(savedSeconds)}</small>
                ) : (
                  <small>No saved watch position is available.</small>
                )}
              </div>
            </div>
            <div className="course-player-video-caption">
              <span>{activeLecture.moduleTitle}</span>
              <strong>{activeLecture.title}</strong>
            </div>
          </section>

          <section className="course-player-lesson-heading">
            <div>
              <p>MODULE {String(activeLecture.moduleOrderIndex + 1).padStart(2, '0')} <span>·</span> LECTURE {String(activeLecture.globalIndex + 1).padStart(2, '0')} OF {lectures.length}</p>
              <h2>{activeLecture.title}</h2>
              <div className="course-player-lesson-meta">
                <span><Clock3 size={14} /> {formatLectureDuration(activeLecture.duration_seconds)}</span>
                <span><BookOpen size={14} /> {activeLecture.moduleTitle}</span>
              </div>
            </div>
            <button
              type="button"
              className={`course-player-complete-button${activeProgress?.completed ? ' is-complete' : ''}`}
              onClick={() => updateProgressMutation.mutate(activeLecture.id)}
              disabled={Boolean(activeProgress?.completed) || updateProgressMutation.isPending}
            >
              {activeProgress?.completed
                ? <><CheckCircle2 size={17} /> Completed</>
                : updateProgressMutation.isPending
                  ? 'Saving…'
                  : <><Check size={17} /> Mark complete</>}
            </button>
          </section>

          {mutationError ? <p className="course-player-inline-error" role="alert">{mutationError}</p> : null}
          {formMessage ? <p className="course-player-inline-success" role="status">{formMessage}</p> : null}

          <div className="course-player-lesson-navigation">
            <button type="button" className="course-player-previous-button" onClick={() => previousLecture && selectLecture(previousLecture)} disabled={!previousLecture}>
              <ArrowLeft size={16} /> Previous lecture
            </button>
            <button type="button" className="course-player-next-button" onClick={() => nextLecture && selectLecture(nextLecture)} disabled={!nextLecture}>
              Next lecture <ArrowRight size={16} />
            </button>
          </div>

          <section className="course-player-detail-panel">
            <div className="course-player-tabs" role="tablist" aria-label="Lecture information">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'is-active' : ''} onClick={() => setActiveTab(tab.id)}>
                    <Icon size={16} /><span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="course-player-tab-content" role="tabpanel">
              {activeTab === 'overview' ? (
                <div className="course-player-overview-content">
                  <div className="course-player-tab-heading"><div><p>LECTURE DETAILS</p><h3>About this lecture</h3></div><span><BookOpen size={18} /></span></div>
                  <p className="course-player-overview-copy">{activeLecture.description?.trim() || 'No description has been provided for this lecture.'}</p>
                  {activeProgress?.last_watched_at ? (
                    <p className="course-player-saved-position">Last activity: {new Date(activeProgress.last_watched_at).toLocaleString()}</p>
                  ) : null}

                  <section className="course-player-ai-insights" aria-labelledby="course-player-ai-insights-title">
                    <div className="course-player-ai-insights-heading">
                      <span><Sparkles size={18} /></span>
                      <div>
                        <h4 id="course-player-ai-insights-title">Learning insights</h4>
                        <p>Uses finalized quiz evidence and existing course embeddings. Nothing recalculates automatically.</p>
                      </div>
                    </div>

                    <div className="course-player-ai-insight-grid">
                      <article className="course-player-ai-insight-card">
                        <div className="course-player-ai-card-heading"><Target size={17} /><strong>Module mastery</strong></div>
                        <p>Check the selected module using submitted and finalized quiz answers.</p>
                        <button type="button" className="course-player-ai-action" onClick={() => moduleMasteryMutation.mutate(activeLecture.moduleId)} disabled={moduleMasteryMutation.isPending}>
                          {moduleMasteryMutation.isPending ? 'Checking…' : 'Check mastery'}
                        </button>
                        {moduleMasteryMutation.isError ? <p className="course-player-ai-error" role="alert">{getApiErrorMessage(moduleMasteryMutation.error, 'Module mastery is temporarily unavailable.')}</p> : null}
                        {masteryPresentation ? (
                          <div className="course-player-ai-result" aria-live="polite">
                            <strong>{masteryPresentation.percentage}</strong>
                            <span>{masteryPresentation.status}</span>
                            <small>{masteryPresentation.evidence}</small>
                            <small>Suggested explanation: {masteryPresentation.explanationMode} · Suggested quiz difficulty: {masteryPresentation.quizDifficulty}</small>
                            <small>Suggestions are advisory only; they do not change your Tutor mode or quiz settings.</small>
                          </div>
                        ) : null}
                      </article>

                      <article className="course-player-ai-insight-card">
                        <div className="course-player-ai-card-heading"><Lightbulb size={17} /><strong>Related free courses</strong></div>
                        <p>Search approved free courses for indexed material related to your lowest assessed module.</p>
                        <button type="button" className="course-player-ai-action" onClick={() => embeddingRecommendationsMutation.mutate(courseId)} disabled={embeddingRecommendationsMutation.isPending}>
                          {embeddingRecommendationsMutation.isPending ? 'Finding…' : 'Find related courses'}
                        </button>
                        {embeddingRecommendationsMutation.isError ? <p className="course-player-ai-error" role="alert">{getApiErrorMessage(embeddingRecommendationsMutation.error, 'Related-course suggestions are temporarily unavailable.')}</p> : null}
                        {currentEmbeddingRecommendations ? (
                          <div className="course-player-ai-result" aria-live="polite">
                            <p>{getEmbeddingRecommendationsMessage(currentEmbeddingRecommendations)}</p>
                            {currentEmbeddingRecommendations.recommendations.map((recommendation) => (
                              <Link className="course-player-ai-recommendation" key={`${recommendation.course_id}:${recommendation.module_id}`} to={`/courses/${encodeURIComponent(recommendation.course_id)}`}>
                                <span><strong>{recommendation.course_title}</strong><small>{recommendation.module_title}</small></span>
                                <ArrowRight size={15} />
                              </Link>
                            ))}
                          </div>
                        ) : null}
                      </article>
                    </div>
                  </section>
                </div>
              ) : null}

              {activeTab === 'notes' ? (
                <div className="course-player-notes-content">
                  <div className="course-player-tab-heading"><div><p>YOUR STUDY SPACE</p><h3>Notes & bookmarks for this lecture</h3></div><span><NotebookPen size={18} /></span></div>
                  <form className="course-player-note-form" onSubmit={handleCreateNote}>
                    <label htmlFor="course-player-note">Add a timestamped note</label>
                    <textarea id="course-player-note" value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} rows={3} maxLength={10_000} placeholder="Write a note about this lecture…" />
                    <div className="course-player-timestamp-input-row">
                      <label htmlFor="course-player-timestamp">Timestamp (seconds)</label>
                      <input id="course-player-timestamp" type="number" min="0" max={activeLecture.duration_seconds ?? undefined} step="1" value={timestampInput} onChange={(event) => setTimestampInput(event.target.value)} />
                    </div>
                    <div><small>Timestamp is saved against the selected lecture. Video playback is not yet enabled.</small><button type="submit" disabled={!noteDraft.trim() || createNoteMutation.isPending}><Plus size={14} /> Save note</button></div>
                  </form>
                  <form className="course-player-note-form course-player-bookmark-form" onSubmit={handleCreateBookmark}>
                    <label htmlFor="course-player-bookmark-timestamp">Save a bookmark at this timestamp</label>
                    <div><small>Uses the timestamp above.</small><button type="submit" disabled={createBookmarkMutation.isPending}><Plus size={14} /> Save bookmark</button></div>
                  </form>
                  {notesQuery.isError ? <p className="course-player-inline-error" role="alert">{getApiErrorMessage(notesQuery.error, 'Your notes could not be loaded.')}</p> : null}
                  {bookmarksQuery.isError ? <p className="course-player-inline-error" role="alert">{getApiErrorMessage(bookmarksQuery.error, 'Your bookmarks could not be loaded.')}</p> : null}
                  <div className="course-player-saved-items-grid">
                    <section>
                      <h4>Saved notes</h4>
                      {notesQuery.isPending ? <p className="course-player-empty-message">Loading notes…</p> : activeNotes.length ? activeNotes.map((note) => (
                        <article className="course-player-saved-item" key={note.id}>
                          <button type="button" className="course-player-timestamp" onClick={() => setTimestampInput(String(note.timestamp_seconds))}>{formatLearningTimestamp(note.timestamp_seconds)}</button>
                          <p>{note.content}</p>
                        </article>
                      )) : <p className="course-player-empty-message">No notes saved for this lecture yet.</p>}
                    </section>
                    <section>
                      <h4>Saved bookmarks</h4>
                      {bookmarksQuery.isPending ? <p className="course-player-empty-message">Loading bookmarks…</p> : activeBookmarks.length ? activeBookmarks.map((bookmark) => (
                        <article className="course-player-saved-item" key={bookmark.id}>
                          <button type="button" className="course-player-timestamp" onClick={() => setTimestampInput(String(bookmark.timestamp_seconds))}>{formatLearningTimestamp(bookmark.timestamp_seconds)}</button>
                          <p>Bookmark saved for {bookmark.lecture_title}</p>
                        </article>
                      )) : <p className="course-player-empty-message">No bookmarks saved for this lecture yet.</p>}
                    </section>
                  </div>
                </div>
              ) : null}

              {activeTab === 'resources' ? (
                <div className="course-player-resources-content">
                  <div className="course-player-tab-heading"><div><p>COURSE MATERIAL</p><h3>Lecture resources</h3></div><span><FileText size={18} /></span></div>
                  <div className="course-player-managed-resource-empty">
                    <FileText size={22} />
                    <strong>{activeLecture.resource_count === 0 ? 'No resources are attached to this lecture' : `${activeLecture.resource_count} resource record(s) are associated with this lecture`}</strong>
                    <p>File access and real uploads remain disabled while GAP-12 file types, size limits, retention and privacy rules are unresolved. No sample or private file links are shown.</p>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        </main>

        <aside className="course-player-curriculum-panel">
          <div className="course-player-curriculum-heading">
            <div><p>COURSE CONTENT</p><h2>Course curriculum</h2></div>
            <span><ListChecks size={18} /></span>
          </div>
          <div className="course-player-curriculum-summary">
            <div><strong>{modules.length}</strong><span>Modules</span></div>
            <div><strong>{lectures.length}</strong><span>Lectures</span></div>
            <div><strong>{formatCourseDuration(lectures)}</strong><span>Course length</span></div>
          </div>
          <div className="course-player-curriculum-progress">
            <div><span>YOUR PROGRESS</span><strong>{courseProgress}%</strong></div>
            <div className="course-player-progress-track"><span style={{ width: `${courseProgress}%` }} /></div>
          </div>
          <div className="course-player-module-list">
            {modules.slice().sort((left, right) => left.order_index - right.order_index).map((module) => {
              const moduleLectures = lectures.filter((lecture) => lecture.moduleId === module.id);
              const moduleCompleted = moduleLectures.filter((lecture) => completedLectureIds.has(lecture.id)).length;
              const isExpanded = expandedModules.has(module.id);
              return (
                <section className={`course-player-module${isExpanded ? ' is-expanded' : ''}`} key={module.id}>
                  <button type="button" className="course-player-module-toggle" onClick={() => toggleModule(module.id)} aria-expanded={isExpanded}>
                    <span className="course-player-module-index">{String(module.order_index + 1).padStart(2, '0')}</span>
                    <span className="course-player-module-copy"><strong>{module.title}</strong><small>{moduleCompleted}/{moduleLectures.length} completed</small></span>
                    <ChevronDown size={17} />
                  </button>
                  {isExpanded ? (
                    <div className="course-player-lesson-list">
                      {moduleLectures.map((lecture) => {
                        const isActive = lecture.id === activeLecture.id;
                        const isComplete = completedLectureIds.has(lecture.id);
                        return (
                          <button type="button" key={lecture.id} className={`course-player-curriculum-lesson${isActive ? ' is-active' : ''}${isComplete ? ' is-complete' : ''}`} onClick={() => selectLecture(lecture)} aria-current={isActive ? 'step' : undefined}>
                            <span className="course-player-lesson-state">{isComplete ? <Check size={13} /> : isActive ? <BookOpen size={12} /> : <span />}</span>
                            <span className="course-player-curriculum-lesson-title">{lecture.title}</span>
                            <small>{formatLectureDuration(lecture.duration_seconds)}</small>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
          <div className="course-player-curriculum-footer"><BookOpen size={15} /><span>Completion is saved by the LMS for your account.</span></div>
        </aside>
      </div>

      <footer className="course-player-footer-note"><span><Info size={14} /> Course data and progress supplied by the LMS</span><Link to="/student/dashboard">Return to your dashboard <ArrowRight size={14} /></Link></footer>
    </div>
  );
}

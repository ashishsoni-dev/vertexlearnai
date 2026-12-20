import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  Flame,
  FileText,
  GraduationCap,
  Layers3,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  downloadMyCertificate,
  getMyBadges,
  getMyCertificates,
  studentOutcomesQueryKeys,
} from '../../services/api/studentOutcomesApi';
import { courseQueryKeys, getPublicCourse } from '../../services/api/coursesApi';
import {
  getMyEnrollments,
  studentDashboardQueryKeys,
} from '../../services/api/studentDashboardApi';
import {
  createMyLectureBookmark,
  createMyLectureNote,
  getMyLearningBookmarks,
  getMyLearningNotes,
  studentLearningQueryKeys,
} from '../../services/api/studentLearningApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  filterStudentLearningBookmarks,
  filterStudentLearningNotes,
  formatLearningTimestamp,
  getStudentLearningCenterStats,
  getStudentLectureOptions,
  normalizeLearningTimestampSeconds,
} from './studentLearningCenterModel';
import { getStudentBadgeIconVariant } from './studentOutcomesModel';
import '../../styles/student-learning-center.css';
import '../../styles/student-learning-center-design-v1.css';

type LearningTab = 'overview' | 'notes' | 'bookmarks' | 'certificates' | 'badges';

type RecordComposer = 'note' | 'bookmark';

const tabs: { id: LearningTab; label: string; icon: typeof BookOpen }[] = [
  { id: 'overview', label: 'Overview', icon: Award },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'bookmarks', label: 'Bookmarks', icon: Bookmark },
  { id: 'certificates', label: 'Certificates', icon: GraduationCap },
  { id: 'badges', label: 'Badges', icon: Trophy },
];

function formatDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function LearningCenterEmpty({ title, description }: { title: string; description: string }) {
  return (
    <div className="learning-center-empty">
      <span><BookOpen size={24} /></span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function StudentLearningCenterPage() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const [activeTab, setActiveTab] = useState<LearningTab>('overview');
  const [noteSearch, setNoteSearch] = useState('');
  const [bookmarkSearch, setBookmarkSearch] = useState('');
  const [composer, setComposer] = useState<RecordComposer | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedLectureId, setSelectedLectureId] = useState('');
  const [timestampInput, setTimestampInput] = useState('0');
  const [noteDraft, setNoteDraft] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [certificateDownloadMessage, setCertificateDownloadMessage] = useState('');

  const enrollmentsQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId),
  });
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
  const certificatesQuery = useQuery({
    queryKey: studentOutcomesQueryKeys.certificates(userId),
    queryFn: getMyCertificates,
    enabled: Boolean(userId),
  });
  const badgesQuery = useQuery({
    queryKey: studentOutcomesQueryKeys.badges(userId),
    queryFn: getMyBadges,
    enabled: Boolean(userId),
  });

  const enrollments = enrollmentsQuery.data?.enrollments ?? [];
  const notes = notesQuery.data?.notes ?? [];
  const bookmarks = bookmarksQuery.data?.bookmarks ?? [];
  const certificates = certificatesQuery.data?.certificates ?? [];
  const badges = badgesQuery.data?.badges ?? [];
  const stats = useMemo(() => getStudentLearningCenterStats(enrollments), [enrollments]);

  useEffect(() => {
    const enrolledCourseIds = new Set(enrollments.map((item) => item.course.id));
    if (selectedCourseId && enrolledCourseIds.has(selectedCourseId)) return;
    setSelectedCourseId(enrollments[0]?.course.id ?? '');
    setSelectedLectureId('');
  }, [enrollments, selectedCourseId]);

  const selectedCourseQuery = useQuery({
    queryKey: courseQueryKeys.detail(selectedCourseId),
    queryFn: () => getPublicCourse(selectedCourseId),
    enabled: Boolean(userId && selectedCourseId),
    staleTime: 5 * 60 * 1000,
  });

  const lectureOptions = useMemo(
    () => getStudentLectureOptions(selectedCourseQuery.data),
    [selectedCourseQuery.data],
  );
  const selectedLecture = lectureOptions.find((lecture) => lecture.id === selectedLectureId);

  useEffect(() => {
    if (lectureOptions.some((lecture) => lecture.id === selectedLectureId)) return;
    setSelectedLectureId(lectureOptions[0]?.id ?? '');
    setTimestampInput('0');
  }, [lectureOptions, selectedLectureId]);

  const filteredNotes = useMemo(
    () => filterStudentLearningNotes(notes, noteSearch),
    [notes, noteSearch],
  );
  const filteredBookmarks = useMemo(
    () => filterStudentLearningBookmarks(bookmarks, bookmarkSearch),
    [bookmarks, bookmarkSearch],
  );

  const createNoteMutation = useMutation({
    mutationFn: (input: { lectureId: string; timestampSeconds: number; content: string }) => createMyLectureNote(
      input.lectureId,
      { timestamp_seconds: input.timestampSeconds, content: input.content },
    ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: studentLearningQueryKeys.notes(userId) });
      setNoteDraft('');
      setComposer(null);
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
      setComposer(null);
      setFormMessage(result.created
        ? 'Your bookmark has been saved to your account.'
        : 'That exact timestamp is already bookmarked.');
    },
  });
  const downloadCertificateMutation = useMutation({
    mutationFn: downloadMyCertificate,
    onSuccess: ({ blob, fileName }) => {
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      setCertificateDownloadMessage('Your certificate download has started.');
    },
    onError: () => setCertificateDownloadMessage('The certificate could not be downloaded. Please try again.'),
  });

  function openComposer(nextComposer: RecordComposer) {
    setFormMessage('');
    setComposer((current) => current === nextComposer ? null : nextComposer);
  }

  function getTimestamp() {
    const parsed = Number(timestampInput);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    const seconds = normalizeLearningTimestampSeconds(parsed);
    if (selectedLecture?.durationSeconds !== null
      && selectedLecture?.durationSeconds !== undefined
      && seconds > selectedLecture.durationSeconds) {
      setFormMessage('The timestamp cannot exceed this lecture’s duration.');
      return null;
    }
    return seconds;
  }

  function handleCreateNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = noteDraft.trim();
    const timestampSeconds = getTimestamp();
    if (!selectedLectureId || !content || timestampSeconds === null) return;
    setFormMessage('');
    createNoteMutation.mutate({ lectureId: selectedLectureId, timestampSeconds, content });
  }

  function handleCreateBookmark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const timestampSeconds = getTimestamp();
    if (!selectedLectureId || timestampSeconds === null) return;
    setFormMessage('');
    createBookmarkMutation.mutate({ lectureId: selectedLectureId, timestampSeconds });
  }

  const enrollmentsError = enrollmentsQuery.isError
    ? getApiErrorMessage(enrollmentsQuery.error, 'Your enrolled courses could not be loaded.')
    : '';
  const notesError = notesQuery.isError
    ? getApiErrorMessage(notesQuery.error, 'Your notes could not be loaded.')
    : '';
  const bookmarksError = bookmarksQuery.isError
    ? getApiErrorMessage(bookmarksQuery.error, 'Your bookmarks could not be loaded.')
    : '';
  const selectedCourseError = selectedCourseQuery.isError
    ? getApiErrorMessage(selectedCourseQuery.error, 'The selected course curriculum could not be loaded.')
    : '';
  const mutationError = createNoteMutation.isError
    ? getApiErrorMessage(createNoteMutation.error, 'Your note could not be saved.')
    : createBookmarkMutation.isError
      ? getApiErrorMessage(createBookmarkMutation.error, 'Your bookmark could not be saved.')
      : '';

  const savedRecordsUnavailable = notesQuery.isPending || notesQuery.isError || bookmarksQuery.isPending || bookmarksQuery.isError;
  const savedRecordsCaption = savedRecordsUnavailable
    ? 'Saved record totals unavailable'
    : `${notes.length} notes · ${bookmarks.length} bookmarks`;

  const composerDisabled = enrollmentsQuery.isPending
    || enrollmentsQuery.isError
    || !selectedCourseId
    || selectedCourseQuery.isPending
    || selectedCourseQuery.isError
    || !selectedLectureId;

  return (
    <div className="screen-page learning-center-page">
      <header className="learning-center-hero">
        <div className="learning-center-hero-copy">
          <p className="lc-eyebrow"><span /> YOUR LEARNING SPACE</p>
          <div className="learning-center-title-row">
            <span className="learning-center-title-icon"><Layers3 size={30} /></span>
            <h1>Learning <span>Center</span></h1>
          </div>
          <p>Your saved notes, lecture bookmarks and learning progress from your VertexLearn account.</p>
          <Link to="/student/dashboard" className="lc-hero-link">Back to dashboard <ArrowRight size={15} /></Link>
        </div>
        <div className="learning-center-hero-art" aria-hidden="true">
          <div className="lc-art-glow" />
          <div className="lc-art-orbit lc-art-orbit-one" />
          <div className="lc-art-orbit lc-art-orbit-two" />
          <div className="lc-art-book lc-art-book-one" />
          <div className="lc-art-book lc-art-book-two" />
          <div className="lc-art-laptop"><span>V</span><i /><i /><i /></div>
          <div className="lc-art-cap"><GraduationCap size={54} /></div>
          <Sparkles className="lc-art-sparkle lc-art-sparkle-one" size={18} />
          <Sparkles className="lc-art-sparkle lc-art-sparkle-two" size={13} />
        </div>
      </header>

      <div className="learning-center-toolbar">
        <div className="learning-center-tabs" role="group" aria-label="Learning center sections">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={activeTab === id} className={activeTab === id ? 'is-active' : ''} onClick={() => setActiveTab(id)}>
              <Icon size={17} /><span>{label}</span>
              {id === 'notes' && notes.length > 0 ? <small>{notes.length}</small> : null}
              {id === 'bookmarks' && bookmarks.length > 0 ? <small>{bookmarks.length}</small> : null}
              {id === 'certificates' && certificates.length > 0 ? <small>{certificates.length}</small> : null}
              {id === 'badges' && badges.length > 0 ? <small>{badges.length}</small> : null}
            </button>
          ))}
        </div>
        <span className="learning-center-period"><CalendarDays size={15} /> Account records</span>
      </div>

      <div className="learning-center-demo-note"><Activity size={15} /><span>Notes, bookmarks, course progress, earned certificates and earned badges are loaded from your signed-in account. Only milestones confirmed by the LMS are displayed.</span></div>

      {enrollmentsQuery.isPending ? <p className="lc-api-state" role="status">Loading your learning records…</p> : null}
      {enrollmentsQuery.isError ? <div className="lc-api-state is-error" role="alert">{enrollmentsError}<button type="button" onClick={() => void enrollmentsQuery.refetch()}>Try again</button></div> : null}

      {formMessage && !composer ? <p className="lc-api-state" role="status">{formMessage}</p> : null}

      {activeTab === 'overview' ? (
        <section className="learning-center-overview" aria-label="Learning overview">
          <div className="learning-center-stats">
            <article className="learning-center-stat-card"><span className="lc-stat-icon lc-stat-icon-violet"><BookOpen size={21} /></span><div><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : stats.enrolledCourses}</strong><span>Enrolled courses</span></div><small>From your account</small></article>
            <article className="learning-center-stat-card"><span className="lc-stat-icon lc-stat-icon-cyan"><CheckCircle2 size={21} /></span><div><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : stats.completedCourses}</strong><span>Courses completed</span></div><small>100% server progress</small></article>
            <article className="learning-center-stat-card"><span className="lc-stat-icon lc-stat-icon-pink"><Target size={21} /></span><div><strong>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : stats.completedLessons}</strong><span>Lessons completed</span></div><small>{enrollmentsQuery.isPending || enrollmentsQuery.isError ? '—' : `${stats.totalLessons} total lessons`}</small></article>
            <article className="learning-center-stat-card"><span className="lc-stat-icon lc-stat-icon-blue"><NotebookPen size={21} /></span><div><strong>{savedRecordsUnavailable ? '—' : notes.length + bookmarks.length}</strong><span>Saved records</span></div><small>{savedRecordsCaption}</small></article>
          </div>

          <div className="learning-center-bottom-grid">
            <section className="lc-panel lc-preview-panel">
              <div className="lc-panel-heading"><div><p className="lc-panel-kicker">CAPTURE WHAT MATTERS</p><h2>My notes</h2></div><button type="button" className="lc-panel-action" onClick={() => { setActiveTab('notes'); openComposer('note'); }}><Plus size={15} /> New note</button></div>
              {notesQuery.isPending ? <p className="lc-api-state">Loading notes…</p> : notesQuery.isError ? <p className="lc-api-state is-error">{notesError}</p> : notes.length ? (
                <div className="lc-preview-list">
                  {notes.slice(0, 3).map((note) => <article key={note.id} className="lc-preview-note-row"><span><NotebookPen size={16} /></span><div><strong>{note.lecture_title}</strong><small>{note.course_title} · {formatLearningTimestamp(note.timestamp_seconds)}</small></div><Link to={`/courses/${encodeURIComponent(note.course_id)}`} aria-label={`View ${note.course_title}`}><ArrowRight size={16} /></Link></article>)}
                </div>
              ) : <LearningCenterEmpty title="No notes yet" description="Create a timestamped note for one of your enrolled lectures." />}
              <button type="button" className="lc-panel-footer-link" onClick={() => setActiveTab('notes')}>Open all notes <ArrowRight size={14} /></button>
            </section>

            <section className="lc-panel lc-preview-panel">
              <div className="lc-panel-heading"><div><p className="lc-panel-kicker">RETURN TO KEY MOMENTS</p><h2>Saved bookmarks</h2></div><span className="lc-panel-icon"><Bookmark size={19} /></span></div>
              {bookmarksQuery.isPending ? <p className="lc-api-state">Loading bookmarks…</p> : bookmarksQuery.isError ? <p className="lc-api-state is-error">{bookmarksError}</p> : bookmarks.length ? (
                <div className="lc-preview-list">
                  {bookmarks.slice(0, 3).map((bookmark) => <article key={bookmark.id} className="lc-preview-note-row"><span><Bookmark size={16} /></span><div><strong>{bookmark.lecture_title}</strong><small>{bookmark.course_title} · {formatLearningTimestamp(bookmark.timestamp_seconds)}</small></div><Link to={`/courses/${encodeURIComponent(bookmark.course_id)}`} aria-label={`View ${bookmark.course_title}`}><ArrowRight size={16} /></Link></article>)}
                </div>
              ) : <LearningCenterEmpty title="No bookmarks yet" description="Save a timestamp in any enrolled lecture." />}
              <button type="button" className="lc-panel-footer-link" onClick={() => setActiveTab('bookmarks')}>Open all bookmarks <ArrowRight size={14} /></button>
            </section>
          </div>
        </section>
      ) : null}

      {activeTab === 'notes' ? (
        <section className="learning-center-section">
          <div className="learning-center-section-heading"><div><p className="lc-panel-kicker">YOUR PERSONAL STUDY SPACE</p><h2>My notes <span>{notes.length}</span></h2><p>Save notes against a real lecture and timestamp. Notes are private to your account.</p></div><button type="button" className="lc-button lc-button-primary" onClick={() => openComposer('note')}><Plus size={16} /> {composer === 'note' ? 'Close form' : 'New note'}</button></div>

          {composer === 'note' ? (
            <form className="lc-note-composer" onSubmit={handleCreateNote}>
              <div className="lc-composer-heading"><span><NotebookPen size={18} /></span><div><strong>Create a learning note</strong><small>Choose one of your enrolled courses, a lecture and a timestamp.</small></div></div>
              <div className="lc-note-composer-fields">
                <label className="lc-note-picker-field">Course<select value={selectedCourseId} onChange={(event) => { setSelectedCourseId(event.target.value); setSelectedLectureId(''); setFormMessage(''); }} disabled={!enrollments.length}><option value="">Choose an enrolled course</option>{enrollments.map((item) => <option key={item.course.id} value={item.course.id}>{item.course.title}</option>)}</select></label>
                <label className="lc-note-picker-field">Lecture<select value={selectedLectureId} onChange={(event) => setSelectedLectureId(event.target.value)} disabled={!lectureOptions.length || selectedCourseQuery.isPending}><option value="">Choose a lecture</option>{lectureOptions.map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.moduleTitle} · {lecture.title}</option>)}</select></label>
              </div>
              {selectedCourseQuery.isPending ? <p className="lc-api-state">Loading the selected course curriculum…</p> : null}
              {selectedCourseError ? <p className="lc-api-state is-error" role="alert">{selectedCourseError}</p> : null}
              <label className="lc-note-picker-field">Timestamp in seconds<input type="number" min="0" max={selectedLecture?.durationSeconds ?? 2_147_483_647} step="1" value={timestampInput} onChange={(event) => setTimestampInput(event.target.value)} required /></label>
              <label className="lc-note-content-label">Your note<textarea value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} rows={4} maxLength={10_000} placeholder="Capture a useful idea, code reminder or question…" required /></label>
              <div className="lc-composer-footer"><span><Clock3 size={14} /> Saved at {formatLearningTimestamp(normalizeLearningTimestampSeconds(Number(timestampInput) || 0))}</span><button type="submit" className="lc-button lc-button-primary" disabled={composerDisabled || !noteDraft.trim() || createNoteMutation.isPending}>{createNoteMutation.isPending ? 'Saving…' : 'Save note'} <Check size={15} /></button></div>
              {!enrollmentsQuery.isPending && !enrollmentsQuery.isError && enrollments.length === 0 ? <p className="lc-api-state">Enroll in a course before creating lecture notes. <Link to="/courses">Browse courses</Link>.</p> : null}
            </form>
          ) : null}

          {mutationError && composer === 'note' ? <p className="lc-api-state is-error" role="alert">{mutationError}</p> : null}
          {formMessage && composer === 'note' ? <p className="lc-api-state" role="status">{formMessage}</p> : null}
          {notesQuery.isPending ? <p className="lc-api-state" role="status">Loading your notes…</p> : null}
          {notesQuery.isError ? <div className="lc-api-state is-error" role="alert">{notesError}<button type="button" onClick={() => void notesQuery.refetch()}>Try again</button></div> : null}
          {!notesQuery.isPending && !notesQuery.isError ? (
            <>
              <div className="lc-list-toolbar"><div className="lc-list-count"><strong>{filteredNotes.length}</strong><span>{filteredNotes.length === 1 ? 'saved note' : 'saved notes'}</span></div><label className="lc-search-field"><Search size={16} /><input value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} placeholder="Search notes or courses…" /><span>Search</span></label></div>
              {filteredNotes.length ? <div className="learning-note-grid">{filteredNotes.map((note) => <article className="learning-note-card" key={note.id}><div className="learning-note-card-top"><span className="learning-note-icon"><NotebookPen size={17} /></span><span className="learning-note-date">{formatDate(note.created_at)}</span></div><div className="learning-note-context"><span>{note.course_title}</span><span>{note.module_title}</span></div><h3>{note.lecture_title}</h3><p className="learning-note-content">{note.content}</p><div className="learning-note-card-footer"><span><Clock3 size={13} /> {formatLearningTimestamp(note.timestamp_seconds)}</span><Link to={`/courses/${encodeURIComponent(note.course_id)}`} className="lc-inline-link">View course <ArrowRight size={13} /></Link></div></article>)}</div> : <LearningCenterEmpty title={noteSearch ? 'No matching notes' : 'Your notes will appear here'} description={noteSearch ? 'Try another search term.' : 'Create a timestamped note for one of your enrolled lectures.'} />}
            </>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'bookmarks' ? (
        <section className="learning-center-section">
          <div className="learning-center-section-heading"><div><p className="lc-panel-kicker">SAVE THE IMPORTANT MOMENTS</p><h2>My bookmarks <span>{bookmarks.length}</span></h2><p>Save a timestamp in an enrolled lecture so you can identify the moment to revisit.</p></div><button type="button" className="lc-button lc-button-primary" onClick={() => openComposer('bookmark')}><Plus size={16} /> {composer === 'bookmark' ? 'Close form' : 'New bookmark'}</button></div>

          {composer === 'bookmark' ? (
            <form className="lc-note-composer" onSubmit={handleCreateBookmark}>
              <div className="lc-composer-heading"><span><Bookmark size={18} /></span><div><strong>Save a lecture moment</strong><small>Choose one of your enrolled courses, a lecture and its timestamp.</small></div></div>
              <div className="lc-note-composer-fields">
                <label className="lc-note-picker-field">Course<select value={selectedCourseId} onChange={(event) => { setSelectedCourseId(event.target.value); setSelectedLectureId(''); setFormMessage(''); }} disabled={!enrollments.length}><option value="">Choose an enrolled course</option>{enrollments.map((item) => <option key={item.course.id} value={item.course.id}>{item.course.title}</option>)}</select></label>
                <label className="lc-note-picker-field">Lecture<select value={selectedLectureId} onChange={(event) => setSelectedLectureId(event.target.value)} disabled={!lectureOptions.length || selectedCourseQuery.isPending}><option value="">Choose a lecture</option>{lectureOptions.map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.moduleTitle} · {lecture.title}</option>)}</select></label>
              </div>
              {selectedCourseQuery.isPending ? <p className="lc-api-state">Loading the selected course curriculum…</p> : null}
              {selectedCourseError ? <p className="lc-api-state is-error" role="alert">{selectedCourseError}</p> : null}
              <label className="lc-note-picker-field">Timestamp in seconds<input type="number" min="0" max={selectedLecture?.durationSeconds ?? 2_147_483_647} step="1" value={timestampInput} onChange={(event) => setTimestampInput(event.target.value)} required /></label>
              <div className="lc-composer-footer"><span><Clock3 size={14} /> Saved at {formatLearningTimestamp(normalizeLearningTimestampSeconds(Number(timestampInput) || 0))}</span><button type="submit" className="lc-button lc-button-primary" disabled={composerDisabled || createBookmarkMutation.isPending}>{createBookmarkMutation.isPending ? 'Saving…' : 'Save bookmark'} <Check size={15} /></button></div>
              {!enrollmentsQuery.isPending && !enrollmentsQuery.isError && enrollments.length === 0 ? <p className="lc-api-state">Enroll in a course before creating bookmarks. <Link to="/courses">Browse courses</Link>.</p> : null}
            </form>
          ) : null}

          {mutationError && composer === 'bookmark' ? <p className="lc-api-state is-error" role="alert">{mutationError}</p> : null}
          {formMessage && composer === 'bookmark' ? <p className="lc-api-state" role="status">{formMessage}</p> : null}
          {bookmarksQuery.isPending ? <p className="lc-api-state" role="status">Loading your bookmarks…</p> : null}
          {bookmarksQuery.isError ? <div className="lc-api-state is-error" role="alert">{bookmarksError}<button type="button" onClick={() => void bookmarksQuery.refetch()}>Try again</button></div> : null}
          {!bookmarksQuery.isPending && !bookmarksQuery.isError ? (
            <>
              <div className="lc-list-toolbar"><div className="lc-list-count"><strong>{filteredBookmarks.length}</strong><span>{filteredBookmarks.length === 1 ? 'saved moment' : 'saved moments'}</span></div><label className="lc-search-field"><Search size={16} /><input value={bookmarkSearch} onChange={(event) => setBookmarkSearch(event.target.value)} placeholder="Search bookmarks or courses…" /><span>Search</span></label></div>
              {filteredBookmarks.length ? <div className="learning-bookmark-grid">{filteredBookmarks.map((bookmark) => <article className="learning-bookmark-card" key={bookmark.id}><div className="learning-bookmark-card-top"><span className="learning-bookmark-icon"><Bookmark size={18} fill="currentColor" /></span><span className="learning-bookmark-time">{formatLearningTimestamp(bookmark.timestamp_seconds)}</span></div><p className="learning-bookmark-course">{bookmark.course_title}</p><h3>{bookmark.lecture_title}</h3><p className="learning-bookmark-module">{bookmark.module_title}</p><div className="learning-bookmark-footer"><span>{formatDate(bookmark.created_at)}</span><Link to={`/courses/${encodeURIComponent(bookmark.course_id)}`} className="lc-button lc-button-secondary lc-button-small">View course <ArrowRight size={14} /></Link></div></article>)}</div> : <LearningCenterEmpty title={bookmarkSearch ? 'No matching bookmarks' : 'No saved moments yet'} description={bookmarkSearch ? 'Try another search term.' : 'Create a bookmark against a timestamp in one of your enrolled lectures.'} />}
            </>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'certificates' ? (
        <section className="learning-center-section">
          <div className="learning-center-section-heading">
            <div><p className="lc-panel-kicker">RECOGNISE YOUR PROGRESS</p><h2>My certificates <span>{certificates.length}</span></h2><p>Certificates issued by the LMS after verified course completion.</p></div>
            <span className="lc-section-icon"><Award size={24} /></span>
          </div>
          {certificatesQuery.isPending ? <p className="lc-api-state" role="status">Loading your certificates…</p> : null}
          {certificatesQuery.isError ? <div className="lc-api-state is-error" role="alert">{getApiErrorMessage(certificatesQuery.error, 'Your certificates could not be loaded.')}<button type="button" onClick={() => void certificatesQuery.refetch()}>Try again</button></div> : null}
          {certificateDownloadMessage ? <p className="lc-api-state" role="status">{certificateDownloadMessage}</p> : null}
          {!certificatesQuery.isPending && !certificatesQuery.isError ? certificates.length ? (
            <div className="lc-certificate-grid">
              {certificates.map((certificate, index) => (
                <article className={`lc-certificate-card${index % 2 ? ' lc-certificate-card-cyan' : ''}`} key={certificate.id}>
                  <div className="lc-certificate-art">
                    <span className="lc-certificate-brand">VERTEXLEARN AI</span>
                    <GraduationCap size={45} />
                    <strong>Certificate of Completion</strong>
                    <small>Verified learning achievement</small>
                    <span className="lc-certificate-watermark">VERIFIED</span>
                  </div>
                  <div className="lc-certificate-info">
                    <span className="lc-preview-status">ISSUED</span>
                    <h3>{certificate.course_title}</h3>
                    <p>Issued {formatDate(certificate.issued_at)}</p>
                    <p>Verification ID: {certificate.verification_id}</p>
                    <button type="button" className="lc-button lc-button-primary" onClick={() => { setCertificateDownloadMessage(''); downloadCertificateMutation.mutate(certificate.id); }} disabled={downloadCertificateMutation.isPending}>
                      <Download size={15} /> {downloadCertificateMutation.isPending ? 'Preparing…' : 'Download PDF'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : <LearningCenterEmpty title="No certificates yet" description="Complete all lessons in an enrolled course. The LMS will issue a certificate when its verified completion rule is met." /> : null}
        </section>
      ) : null}

      {activeTab === 'badges' ? (
        <section className="learning-center-section">
          <div className="learning-center-section-heading">
            <div><p className="lc-panel-kicker">LEARNING MILESTONES</p><h2>Earned badges <span>{badges.length}</span></h2><p>Achievements awarded by the LMS from your recorded learning activity.</p></div>
            <span className="lc-section-icon"><Trophy size={24} /></span>
          </div>
          {badgesQuery.isPending ? <p className="lc-api-state" role="status">Loading your badges…</p> : null}
          {badgesQuery.isError ? <div className="lc-api-state is-error" role="alert">{getApiErrorMessage(badgesQuery.error, 'Your earned badges could not be loaded.')}<button type="button" onClick={() => void badgesQuery.refetch()}>Try again</button></div> : null}
          {!badgesQuery.isPending && !badgesQuery.isError ? badges.length ? (
            <>
              <div className="lc-badge-explainer"><BadgeCheck size={22} /><div><strong>Verified achievements</strong><span>Only badges returned as earned by the LMS are displayed. Locked or untracked milestones are not estimated.</span></div></div>
              <div className="lc-badge-grid">
                {badges.map((badge) => {
                  const variant = getStudentBadgeIconVariant(badge.name);
                  const BadgeIcon = variant === 'course' ? GraduationCap : variant === 'streak' ? Flame : variant === 'quiz' ? Target : Award;
                  return (
                    <article className="lc-badge-card is-earned" key={badge.id}>
                      <span className="lc-badge-art"><BadgeIcon size={31} /></span>
                      <span className="lc-badge-state is-earned">Earned</span>
                      <h3>{badge.name}</h3>
                      <p>{badge.description}</p>
                      <span className="lc-badge-earned-mark"><CheckCircle2 size={13} /> Earned {formatDate(badge.earned_at)}</span>
                    </article>
                  );
                })}
              </div>
            </>
          ) : <LearningCenterEmpty title="No badges earned yet" description="Keep learning and completing quizzes. Eligible achievements will appear here once the LMS awards them." /> : null}
        </section>
      ) : null}

      <footer className="learning-center-footer-note"><span><Activity size={14} /> Your notes, bookmarks, course progress, certificates and earned badges are read from the LMS. Editing and deletion controls are omitted where the current API does not expose those operations.</span><Link to="/student/dashboard">Return to dashboard <ArrowRight size={14} /></Link></footer>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, CheckCircle2, Clock3, FileText, Layers3, LoaderCircle, LockKeyhole, Plus, Save, Trash2 } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  createInstructorCourse,
  createInstructorLecture,
  createInstructorModule,
  getManagedInstructorCourse,
  instructorCourseBuilderQueryKeys,
  reorderInstructorLectures,
  reorderInstructorModules,
  updateInstructorCourse,
  updateInstructorLecture,
  updateInstructorModule,
} from '../../services/api/instructorCourseBuilderApi';
import { instructorCoursesQueryKeys } from '../../services/api/instructorCoursesApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  createInstructorCourseBuilderDraft,
  createLocalBuilderId,
  getBuilderStatusLabel,
  isPersistedBuilderRecord,
  mapManagedCourseToBuilderDraft,
  nextUnusedOrderIndex,
  parseDurationInput,
  validateInstructorCourseDraft,
  type InstructorCourseBuilderDraft,
  type InstructorCourseBuilderModuleDraft,
} from './instructorCourseBuilderModel';
import '../../styles/instructor-course-builder-live.css';

const categoryOptions = [
  'Development',
  'Web Development',
  'Frontend Engineering',
  'Backend Engineering',
  'Artificial Intelligence',
  'Data & Analytics',
  'Design',
  'Business & Career',
];

function updateModuleDraft(
  draft: InstructorCourseBuilderDraft,
  moduleId: string,
  update: Partial<InstructorCourseBuilderModuleDraft>,
): InstructorCourseBuilderDraft {
  return {
    ...draft,
    modules: draft.modules.map((module) => module.id === moduleId ? { ...module, ...update } : module),
  };
}

export function InstructorCourseBuilderPage() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const detailQuery = useQuery({
    queryKey: instructorCourseBuilderQueryKeys.detail(userId, courseId ?? ''),
    queryFn: () => getManagedInstructorCourse(courseId as string),
    enabled: Boolean(userId && courseId),
    staleTime: 30_000,
  });
  const [draft, setDraft] = useState<InstructorCourseBuilderDraft>(createInstructorCourseBuilderDraft);
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);
  const [activeLectureId, setActiveLectureId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);
  const loadedCourseIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!courseId) {
      if (loadedCourseIdRef.current !== null) {
        loadedCourseIdRef.current = null;
        setDraft(createInstructorCourseBuilderDraft());
        setActiveModuleId(null);
        setActiveLectureId(null);
        setFeedback(null);
      }
      return;
    }
    if (!detailQuery.data || detailQuery.data.course.id !== courseId || loadedCourseIdRef.current === courseId) return;
    const mapped = mapManagedCourseToBuilderDraft(detailQuery.data);
    loadedCourseIdRef.current = courseId;
    setDraft(mapped);
    setActiveModuleId(mapped.modules[0]?.id ?? null);
    setActiveLectureId(mapped.modules[0]?.lessons[0]?.id ?? null);
    setFeedback(null);
  }, [courseId, detailQuery.data]);

  const activeModule = draft.modules.find((module) => module.id === activeModuleId) ?? null;
  const activeLecture = activeModule?.lessons.find((lesson) => lesson.id === activeLectureId) ?? null;
  const allLessonCount = draft.modules.reduce((total, module) => total + module.lessons.length, 0);
  const currentStatus = getBuilderStatusLabel(draft.status);

  const patchDraft = (updates: Partial<InstructorCourseBuilderDraft>) => {
    setDraft((current) => ({ ...current, ...updates }));
  };

  const addModule = () => {
    const module = {
      id: createLocalBuilderId('module'),
      title: `Module ${draft.modules.length + 1}`,
      description: '',
      orderIndex: nextUnusedOrderIndex(draft.modules),
      lessons: [],
    };
    setDraft((current) => ({ ...current, modules: [...current.modules, module] }));
    setActiveModuleId(module.id);
    setActiveLectureId(null);
    setFeedback({ kind: 'info', message: 'Module added locally. Save the course to write it to the LMS.' });
  };

  const addLesson = (moduleId: string) => {
    const module = draft.modules.find((item) => item.id === moduleId);
    if (!module) return;
    const lesson = {
      id: createLocalBuilderId('lecture'),
      title: 'New lesson',
      description: '',
      durationText: '',
      durationSeconds: null,
      orderIndex: nextUnusedOrderIndex(module.lessons),
    };
    setDraft((current) => updateModuleDraft(current, moduleId, { lessons: [...(current.modules.find((item) => item.id === moduleId)?.lessons ?? []), lesson] }));
    setActiveModuleId(moduleId);
    setActiveLectureId(lesson.id);
    setFeedback({ kind: 'info', message: 'Lesson added locally. Save the course to write it to the LMS.' });
  };

  const removeLocalModule = (moduleId: string) => {
    if (isPersistedBuilderRecord(moduleId)) return;
    const nextModules = draft.modules.filter((module) => module.id !== moduleId);
    setDraft((current) => ({ ...current, modules: current.modules.filter((module) => module.id !== moduleId) }));
    if (activeModuleId === moduleId) {
      setActiveModuleId(nextModules[0]?.id ?? null);
      setActiveLectureId(nextModules[0]?.lessons[0]?.id ?? null);
    }
  };

  const removeLocalLecture = (moduleId: string, lectureId: string) => {
    if (isPersistedBuilderRecord(lectureId)) return;
    const module = draft.modules.find((item) => item.id === moduleId);
    const remaining = module?.lessons.filter((lesson) => lesson.id !== lectureId) ?? [];
    setDraft((current) => updateModuleDraft(current, moduleId, { lessons: remaining }));
    if (activeLectureId === lectureId) setActiveLectureId(remaining[0]?.id ?? null);
  };

  const moveModule = (moduleId: string, direction: -1 | 1) => {
    setDraft((current) => {
      const index = current.modules.findIndex((module) => module.id === moduleId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.modules.length) return current;
      const modules = [...current.modules];
      [modules[index], modules[target]] = [modules[target], modules[index]];
      return { ...current, modules };
    });
  };

  const moveLecture = (moduleId: string, lectureId: string, direction: -1 | 1) => {
    setDraft((current) => updateModuleDraft(current, moduleId, {
      lessons: (() => {
        const module = current.modules.find((item) => item.id === moduleId);
        if (!module) return [];
        const index = module.lessons.findIndex((lesson) => lesson.id === lectureId);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= module.lessons.length) return module.lessons;
        const lessons = [...module.lessons];
        [lessons[index], lessons[target]] = [lessons[target], lessons[index]];
        return lessons;
      })(),
    }));
  };

  const saveCourse = async () => {
    const validationMessage = validateInstructorCourseDraft(draft);
    if (validationMessage) {
      setFeedback({ kind: 'error', message: validationMessage });
      return;
    }

    setSaving(true);
    setFeedback(null);
    let savedCourseId = draft.id ?? courseId ?? null;
    let savedStatus: InstructorCourseBuilderDraft['status'] = draft.status;

    try {
      const courseInput = {
        title: draft.title.trim(),
        description: draft.description.trim(),
        category: draft.category?.trim() ?? '',
        difficulty: draft.difficulty,
        price: draft.price,
      };

      if (!savedCourseId) {
        const created = await createInstructorCourse(courseInput);
        savedCourseId = created.course.id;
        savedStatus = created.course.status;
        loadedCourseIdRef.current = savedCourseId;
        setDraft((current) => ({ ...current, id: savedCourseId, status: savedStatus }));
        navigate(`/instructor/courses/${savedCourseId}/edit`, { replace: true });
      } else {
        const updated = await updateInstructorCourse(savedCourseId, courseInput);
        savedStatus = updated.course.status;
        setDraft((current) => ({ ...current, id: savedCourseId, status: savedStatus }));
      }

      if (!savedCourseId) throw new Error('The course record ID was not returned by the LMS.');
      const finalModuleIds: string[] = [];
      let nextModuleOrder = nextUnusedOrderIndex(draft.modules.filter((module) => isPersistedBuilderRecord(module.id)));

      for (const module of draft.modules) {
        let persistedModuleId = module.id;
        if (isPersistedBuilderRecord(module.id)) {
          await updateInstructorModule(module.id, {
            title: module.title.trim(),
            description: module.description.trim() || null,
          });
        } else {
          const createdModule = await createInstructorModule(savedCourseId, {
            title: module.title.trim(),
            description: module.description.trim() || null,
            order_index: nextModuleOrder,
          });
          persistedModuleId = createdModule.module.id;
          const createdOrderIndex = nextModuleOrder;
          nextModuleOrder += 1;
          setDraft((current) => ({
            ...current,
            modules: current.modules.map((item) => item.id === module.id
              ? { ...item, id: persistedModuleId, orderIndex: createdOrderIndex }
              : item),
          }));
          setActiveModuleId((current) => current === module.id ? persistedModuleId : current);
        }
        finalModuleIds.push(persistedModuleId);

        const finalLectureIds: string[] = [];
        let nextLectureOrder = nextUnusedOrderIndex(module.lessons.filter((lesson) => isPersistedBuilderRecord(lesson.id)));
        for (const lesson of module.lessons) {
          const durationSeconds = parseDurationInput(lesson.durationText);
          let persistedLectureId = lesson.id;
          if (isPersistedBuilderRecord(lesson.id)) {
            await updateInstructorLecture(lesson.id, {
              title: lesson.title.trim(),
              description: lesson.description.trim() || null,
              duration_seconds: durationSeconds,
            });
          } else {
            const createdLecture = await createInstructorLecture(persistedModuleId, {
              title: lesson.title.trim(),
              description: lesson.description.trim() || null,
              duration_seconds: durationSeconds,
              order_index: nextLectureOrder,
            });
            persistedLectureId = createdLecture.lecture.id;
            const createdOrderIndex = nextLectureOrder;
            nextLectureOrder += 1;
            setDraft((current) => ({
              ...current,
              modules: current.modules.map((item) => item.id !== module.id && item.id !== persistedModuleId ? item : {
                ...item,
                lessons: item.lessons.map((entry) => entry.id === lesson.id
                  ? { ...entry, id: persistedLectureId, orderIndex: createdOrderIndex, durationSeconds }
                  : entry),
              }),
            }));
            setActiveLectureId((current) => current === lesson.id ? persistedLectureId : current);
          }
          finalLectureIds.push(persistedLectureId);
        }

        if (finalLectureIds.length) await reorderInstructorLectures(persistedModuleId, finalLectureIds);
      }

      if (finalModuleIds.length) await reorderInstructorModules(savedCourseId, finalModuleIds);
      await queryClient.invalidateQueries({ queryKey: instructorCoursesQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: instructorCourseBuilderQueryKeys.detail(userId, savedCourseId) });
      setDraft((current) => ({ ...current, id: savedCourseId, status: savedStatus }));
      setFeedback({
        kind: 'success',
        message: `Course and supported curriculum metadata saved. Current status: ${getBuilderStatusLabel(savedStatus)}.`,
      });
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: `${getApiErrorMessage(error, 'The course could not be fully saved.')} ${savedCourseId ? `Course record ${savedCourseId.slice(0, 8)} may already contain earlier successful writes. Reopen it from My Courses before retrying so the editor reloads the server state.` : ''}`.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  if (courseId && detailQuery.isPending) {
    return <div className="live-course-builder screen-page" role="status"><LoaderCircle className="live-course-spinner" size={22} /> Loading the managed course from the LMS…</div>;
  }

  if (courseId && detailQuery.isError) {
    return (
      <div className="live-course-builder screen-page">
        <div className="live-course-panel" role="alert"><h1>Unable to open this course</h1><p>{getApiErrorMessage(detailQuery.error, 'The course details could not be loaded.')}</p><button type="button" onClick={() => void detailQuery.refetch()}>Try again</button> <Link to="/instructor/courses">Back to my courses</Link></div>
      </div>
    );
  }

  if (courseId && detailQuery.data && detailQuery.data.course.id !== courseId) {
    return <div className="live-course-builder screen-page" role="status">Checking course access…</div>;
  }

  return (
    <div className="live-course-builder screen-page">
      <div className="live-course-topbar">
        <Link to="/instructor/courses"><ArrowLeft size={16} /> My courses</Link>
        <span><LockKeyhole size={14} /> Saved through the authenticated LMS API</span>
      </div>
      <header className="live-course-header">
        <div><p className="live-course-eyebrow">INSTRUCTOR COURSE AUTHORING</p><h1>{draft.id ? 'Edit course' : 'Create a course'}</h1><p>Update course details and ordered curriculum metadata.</p></div>
        <div className="live-course-status"><span>Server status</span><strong>{currentStatus}</strong></div>
      </header>

      {feedback ? <div className={`live-course-feedback live-course-feedback--${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.message}</div> : null}

      <div className="live-course-layout">
        <main className="live-course-main">
          <section className="live-course-panel">
            <div className="live-course-panel-heading"><span><FileText size={18} /></span><div><h2>Course details</h2><p>These fields are persisted by the existing course API.</p></div></div>
            <div className="live-course-form-grid">
              <label>Course title<input disabled={saving} value={draft.title} maxLength={200} onChange={(event) => patchDraft({ title: event.target.value })} placeholder="e.g. Full-Stack Web Development" /></label>
              <label>Category<select disabled={saving} value={draft.category ?? ''} onChange={(event) => patchDraft({ category: event.target.value || null })}><option value="">Choose category</option>{draft.category && !categoryOptions.includes(draft.category) ? <option value={draft.category}>{draft.category}</option> : null}{categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
              <label>Difficulty<select disabled={saving} value={draft.difficulty ?? ''} onChange={(event) => patchDraft({ difficulty: (event.target.value || null) as InstructorCourseBuilderDraft['difficulty'] })}><option value="">Choose difficulty</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
              <label className="live-course-span-two">Description<textarea disabled={saving} value={draft.description} maxLength={500} rows={4} onChange={(event) => patchDraft({ description: event.target.value })} placeholder="Describe the course and what learners will understand." /></label>
            </div>
            <div className="live-course-contract-note"><LockKeyhole size={15} /><span>Paid checkout stays disabled. Existing price metadata is preserved, but this builder creates new courses as free because the API contract does not define a currency for instructor-entered prices.</span></div>
          </section>

          <section className="live-course-panel">
            <div className="live-course-panel-heading live-course-panel-heading--between"><div className="live-course-panel-heading"><span><Layers3 size={18} /></span><div><h2>Curriculum</h2><p>{draft.modules.length} modules · {allLessonCount} lessons</p></div></div><button type="button" className="live-course-secondary-button" disabled={saving} onClick={addModule}><Plus size={15} /> Add module</button></div>
            {draft.modules.length ? (
              <div className="live-course-modules">
                {draft.modules.map((module, moduleIndex) => (
                  <article className={`live-course-module${activeModuleId === module.id ? ' is-active' : ''}`} key={module.id}>
                    <div className="live-course-module-head">
                      <button type="button" className="live-course-module-select" onClick={() => { setActiveModuleId(module.id); setActiveLectureId(module.lessons[0]?.id ?? null); }}><strong>{String(moduleIndex + 1).padStart(2, '0')}</strong><span>{module.title || 'Untitled module'}<small>{module.lessons.length} lessons</small></span></button>
                      <div className="live-course-order-actions">
                        <button type="button" aria-label="Move module up" disabled={saving || moduleIndex === 0} onClick={() => moveModule(module.id, -1)}><ArrowUp size={14} /></button>
                        <button type="button" aria-label="Move module down" disabled={saving || moduleIndex === draft.modules.length - 1} onClick={() => moveModule(module.id, 1)}><ArrowDown size={14} /></button>
                        <button type="button" aria-label="Remove module" title={isPersistedBuilderRecord(module.id) ? 'The API does not support deleting saved modules.' : 'Remove unsaved module'} disabled={saving || isPersistedBuilderRecord(module.id)} onClick={() => removeLocalModule(module.id)}><Trash2 size={14} /></button>
                      </div>
                    </div>
                    <label className="live-course-module-title">Module title<input disabled={saving} value={module.title} onFocus={() => setActiveModuleId(module.id)} onChange={(event) => setDraft((current) => updateModuleDraft(current, module.id, { title: event.target.value }))} /></label>
                    <label className="live-course-module-title">Module description<input disabled={saving} value={module.description} onChange={(event) => setDraft((current) => updateModuleDraft(current, module.id, { description: event.target.value }))} placeholder="Optional module description" /></label>
                    <div className="live-course-lesson-heading"><strong>Lessons</strong><button type="button" disabled={saving} onClick={() => addLesson(module.id)}><Plus size={14} /> Add lesson</button></div>
                    {module.lessons.length ? module.lessons.map((lesson, lessonIndex) => (
                      <div className={`live-course-lesson${activeLectureId === lesson.id && activeModuleId === module.id ? ' is-active' : ''}`} key={lesson.id}>
                        <button type="button" className="live-course-lesson-select" onClick={() => { setActiveModuleId(module.id); setActiveLectureId(lesson.id); }}><BookOpen size={15} /><span>{lesson.title || 'Untitled lesson'}<small>{lesson.durationText || 'Duration not set'}</small></span></button>
                        <div className="live-course-order-actions">
                          <button type="button" aria-label="Move lesson up" disabled={saving || lessonIndex === 0} onClick={() => moveLecture(module.id, lesson.id, -1)}><ArrowUp size={13} /></button>
                          <button type="button" aria-label="Move lesson down" disabled={saving || lessonIndex === module.lessons.length - 1} onClick={() => moveLecture(module.id, lesson.id, 1)}><ArrowDown size={13} /></button>
                          <button type="button" aria-label="Remove lesson" title={isPersistedBuilderRecord(lesson.id) ? 'The API does not support deleting saved lectures.' : 'Remove unsaved lesson'} disabled={saving || isPersistedBuilderRecord(lesson.id)} onClick={() => removeLocalLecture(module.id, lesson.id)}><Trash2 size={13} /></button>
                        </div>
                      </div>
                    )) : <p className="live-course-empty-inline">No lessons in this module yet.</p>}
                  </article>
                ))}
              </div>
            ) : <div className="live-course-empty"><Layers3 size={24} /><strong>No modules yet</strong><p>Add a module, then add lessons to it.</p></div>}

            {activeModule && activeLecture ? (
              <div className="live-course-lecture-editor">
                <h3>Edit lesson metadata</h3>
                <label>Lesson title<input disabled={saving} value={activeLecture.title} onChange={(event) => setDraft((current) => updateModuleDraft(current, activeModule.id, { lessons: activeModule.lessons.map((lesson) => lesson.id === activeLecture.id ? { ...lesson, title: event.target.value } : lesson) }))} /></label>
                <div className="live-course-form-grid">
                  <label>Duration (minutes:seconds)<input disabled={saving} value={activeLecture.durationText} onChange={(event) => setDraft((current) => updateModuleDraft(current, activeModule.id, { lessons: activeModule.lessons.map((lesson) => lesson.id === activeLecture.id ? { ...lesson, durationText: event.target.value } : lesson) }))} placeholder="05:30" /></label>
                  <label>Lesson description<input disabled={saving} value={activeLecture.description} onChange={(event) => setDraft((current) => updateModuleDraft(current, activeModule.id, { lessons: activeModule.lessons.map((lesson) => lesson.id === activeLecture.id ? { ...lesson, description: event.target.value } : lesson) }))} placeholder="Optional" /></label>
                </div>
                <p className="live-course-contract-note">The current API stores title, description, duration and transcript metadata. It does not store the old UI's lesson-type selection.</p>
              </div>
            ) : null}
          </section>

          <section className="live-course-panel">
            <div className="live-course-panel-heading"><span><LockKeyhole size={18} /></span><div><h2>Learning materials</h2><p>File and thumbnail handling are not enabled in this checkpoint.</p></div></div>
            <div className="live-course-blocked"><LockKeyhole size={18} /><div><strong>Uploads remain disabled under GAP-12.</strong><p>No file picker, object-storage write, thumbnail upload or fake resource attachment is provided. This section will remain blocked until the upload allowlist, size limits, retention and privacy policy are approved.</p></div></div>
          </section>

          <div className="live-course-actions"><Link to="/instructor/courses" className="live-course-cancel">Cancel</Link><button type="button" className="live-course-save-button" disabled={saving} onClick={() => void saveCourse()}>{saving ? <LoaderCircle className="live-course-spinner" size={17} /> : <Save size={16} />}{saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create course'}</button></div>
        </main>

        <aside className="live-course-aside">
          <section className="live-course-panel"><h2>Course status</h2><div className="live-course-status-large">{currentStatus}</div><p>{draft.id ? 'Status is read from the LMS. Instructor edits to approved or rejected courses return them to pending review.' : 'The existing API creates each new course with pending review status; it does not expose a separate draft or submit action.'}</p></section>
          <section className="live-course-panel"><h2>Saved curriculum</h2><div className="live-course-stat"><span>Modules</span><strong>{draft.modules.length}</strong></div><div className="live-course-stat"><span>Lessons</span><strong>{allLessonCount}</strong></div><div className="live-course-stat"><span>Server record</span><strong>{draft.id ? draft.id.slice(0, 8) : 'Not created'}</strong></div><p>Saved modules and lessons cannot be deleted because the current API has no delete endpoints. Only unsaved entries can be removed here.</p></section>
          <section className="live-course-panel live-course-aside-note"><CheckCircle2 size={18} /><div><strong>Ownership enforced by Express</strong><p>All reads and writes use authenticated APIs. The server checks instructor ownership and tenant scope.</p></div></section>
          <section className="live-course-panel live-course-aside-note"><Clock3 size={18} /><div><strong>Multi-step save</strong><p>Course and curriculum records are written through separate API calls, not one transaction. After a save error, reopen the course to reload the authoritative server state before retrying.</p></div></section>
        </aside>
      </div>
    </div>
  );
}

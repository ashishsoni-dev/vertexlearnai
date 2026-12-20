import { create } from 'zustand';

export interface StudentLearningNote {
  id: string;
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  lessonKey: string;
  lessonTitle: string;
  timestampSeconds: number;
  content: string;
  createdAt: string;
}

export interface StudentLearningBookmark {
  id: string;
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  lessonKey: string;
  lessonTitle: string;
  timestampSeconds: number;
  createdAt: string;
}

export interface StudentPlaybackPosition {
  lessonKey: string;
  seconds: number;
  updatedAt: string;
}

export interface StudentStudyPlanTask {
  id: string;
  title: string;
  durationMinutes: number;
  completed: boolean;
}

export interface StudentStudyPlan {
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  tasks: StudentStudyPlanTask[];
  createdAt: string;
}

type NewStudentNote = Omit<StudentLearningNote, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

type NewStudentBookmark = Omit<StudentLearningBookmark, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

interface StudentLearningState {
  notes: StudentLearningNote[];
  bookmarks: StudentLearningBookmark[];
  playbackPositions: Record<string, StudentPlaybackPosition>;
  studyPlans: Record<string, StudentStudyPlan>;
  masteredFlashcardIds: string[];
  saveStudyPlan: (plan: Omit<StudentStudyPlan, 'createdAt'>) => void;
  toggleStudyPlanTask: (courseId: string, taskId: string) => void;
  markFlashcardMastered: (flashcardId: string) => void;
  unmarkFlashcardMastered: (flashcardId: string) => void;
  savePlaybackPosition: (courseId: string, lessonKey: string, seconds: number) => void;
  addNote: (note: NewStudentNote) => void;
  updateNote: (id: string, content: string) => void;
  removeNote: (id: string) => void;
  addBookmark: (bookmark: NewStudentBookmark) => void;
  removeBookmark: (id: string) => void;
}


const initialNotes: StudentLearningNote[] = [
  {
    id: 'sample-note-js-events',
    courseId: 'javascript-foundations',
    courseTitle: 'JavaScript Foundations',
    moduleTitle: 'Working with the webpage',
    lessonKey: '2-1',
    lessonTitle: 'Events and event listeners',
    timestampSeconds: 312,
    content: 'An event listener waits for an event, then runs the callback function we provide. It keeps the event logic separate from the HTML.',
    createdAt: '2026-11-08T10:15:00.000Z',
  },
  {
    id: 'sample-note-python-data',
    courseId: 'python-data-literacy',
    courseTitle: 'Python for Data Literacy',
    moduleTitle: 'Exploring data',
    lessonKey: '2-0',
    lessonTitle: 'Reading a small dataset',
    timestampSeconds: 188,
    content: 'Before analysing a dataset, inspect a few rows and check the column names so you understand what each value represents.',
    createdAt: '2026-11-09T08:40:00.000Z',
  },
];

const initialBookmarks: StudentLearningBookmark[] = [
  {
    id: 'sample-bookmark-js-events',
    courseId: 'javascript-foundations',
    courseTitle: 'JavaScript Foundations',
    moduleTitle: 'Working with the webpage',
    lessonKey: '2-1',
    lessonTitle: 'Events and event listeners',
    timestampSeconds: 312,
    createdAt: '2026-11-08T10:18:00.000Z',
  },
  {
    id: 'sample-bookmark-python-data',
    courseId: 'python-data-literacy',
    courseTitle: 'Python for Data Literacy',
    moduleTitle: 'Exploring data',
    lessonKey: '2-0',
    lessonTitle: 'Reading a small dataset',
    timestampSeconds: 188,
    createdAt: '2026-11-09T08:43:00.000Z',
  },
];

function createLocalId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const useStudentLearningStore = create<StudentLearningState>((set) => ({
  notes: initialNotes,
  bookmarks: initialBookmarks,
  playbackPositions: {},
  studyPlans: {},
  masteredFlashcardIds: [],
  saveStudyPlan: (plan) => set((state) => {
    const existingPlan = state.studyPlans[plan.courseId];
    const existingCompletion = new Map(existingPlan?.tasks.map((task) => [task.id, task.completed]) ?? []);

    return {
      studyPlans: {
        ...state.studyPlans,
        [plan.courseId]: {
          ...plan,
          createdAt: existingPlan?.createdAt ?? new Date().toISOString(),
          tasks: plan.tasks.map((task) => ({
            ...task,
            completed: existingCompletion.get(task.id) ?? task.completed,
          })),
        },
      },
    };
  }),
  toggleStudyPlanTask: (courseId, taskId) => set((state) => {
    const plan = state.studyPlans[courseId];
    if (!plan) return state;

    return {
      studyPlans: {
        ...state.studyPlans,
        [courseId]: {
          ...plan,
          tasks: plan.tasks.map((task) => task.id === taskId ? { ...task, completed: !task.completed } : task),
        },
      },
    };
  }),
  markFlashcardMastered: (flashcardId) => set((state) => ({
    masteredFlashcardIds: state.masteredFlashcardIds.includes(flashcardId)
      ? state.masteredFlashcardIds
      : [...state.masteredFlashcardIds, flashcardId],
  })),
  unmarkFlashcardMastered: (flashcardId) => set((state) => ({
    masteredFlashcardIds: state.masteredFlashcardIds.filter((id) => id !== flashcardId),
  })),
  savePlaybackPosition: (courseId, lessonKey, seconds) => set((state) => ({
    playbackPositions: {
      ...state.playbackPositions,
      [courseId]: {
        lessonKey,
        seconds: Math.max(0, Number.isFinite(seconds) ? seconds : 0),
        updatedAt: new Date().toISOString(),
      },
    },
  })),
  addNote: (note) => set((state) => ({
    notes: [
      {
        ...note,
        id: note.id ?? createLocalId('note'),
        createdAt: note.createdAt ?? new Date().toISOString(),
      },
      ...state.notes,
    ],
  })),
  updateNote: (id, content) => set((state) => ({
    notes: state.notes.map((note) => note.id === id ? { ...note, content } : note),
  })),
  removeNote: (id) => set((state) => ({
    notes: state.notes.filter((note) => note.id !== id),
  })),
  addBookmark: (bookmark) => set((state) => {
    const alreadySaved = state.bookmarks.some((item) =>
      item.courseId === bookmark.courseId
      && item.lessonKey === bookmark.lessonKey
      && item.timestampSeconds === bookmark.timestampSeconds,
    );

    if (alreadySaved) return state;

    return {
      bookmarks: [
        {
          ...bookmark,
          id: bookmark.id ?? createLocalId('bookmark'),
          createdAt: bookmark.createdAt ?? new Date().toISOString(),
        },
        ...state.bookmarks,
      ],
    };
  }),
  removeBookmark: (id) => set((state) => ({
    bookmarks: state.bookmarks.filter((bookmark) => bookmark.id !== id),
  })),
}));

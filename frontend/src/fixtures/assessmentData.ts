export type AssignmentStatus = 'Pending' | 'Submitted' | 'Reviewed';
export type QuizStatus = 'Not started' | 'Completed';
export type QuizQuestionType = 'single' | 'multiple' | 'short-answer';

export interface DemoAssignment {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  dueDate: string;
  dueLabel: string;
  status: AssignmentStatus;
  instructions: string;
  acceptedTypes: string[];
  maxFileSizeMb: number;
}

export interface DemoQuizQuestion {
  id: string;
  type: QuizQuestionType;
  prompt: string;
  code?: string[];
  options?: string[];
  correctAnswer?: string | string[];
  explanation?: string;
  placeholder?: string;
}

export interface DemoQuiz {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  dueDate: string;
  dueLabel: string;
  timeLimitMinutes: number;
  attemptsAllowed: number;
  passingScore: number;
  status: QuizStatus;
  previousScore?: string;
  questions: DemoQuizQuestion[];
}

export interface RecentSubmission {
  id: string;
  title: string;
  courseTitle: string;
  submittedOn: string;
  resultLabel: string;
  resultTone: 'success' | 'neutral';
  type: 'Assignment' | 'Quiz';
}

// Fictional Phase 1 data. File selection, submissions and quiz attempts remain local demos.
export const demoAssignments: DemoAssignment[] = [
  {
    id: 'arrays-practice-assignment',
    title: 'Finish array methods practice',
    courseId: 'javascript-foundations',
    courseTitle: 'JavaScript Foundations',
    moduleTitle: 'Module 2 · Working with arrays',
    dueDate: 'Nov 10, 2026',
    dueLabel: 'Due today',
    status: 'Pending',
    instructions: 'Complete the array methods practice. Include short examples that demonstrate map(), filter() and reduce(), then submit your work as a JavaScript file or ZIP archive.',
    acceptedTypes: ['.js', '.ts', '.zip', '.pdf'],
    maxFileSizeMb: 20,
  },
  {
    id: 'mongodb-crud-assignment',
    title: 'MongoDB CRUD Operations',
    courseId: 'mongodb-complete-guide',
    courseTitle: 'MongoDB Complete Guide',
    moduleTitle: 'Module 2 · CRUD fundamentals',
    dueDate: 'Nov 13, 2026',
    dueLabel: 'Due in 3 days',
    status: 'Pending',
    instructions: 'Prepare a small set of create, read, update and delete examples using a sample collection. Submit your source code with a short README explaining how to run it.',
    acceptedTypes: ['.js', '.ts', '.zip', '.pdf'],
    maxFileSizeMb: 20,
  },
  {
    id: 'react-components-assignment',
    title: 'React Components Mini Project',
    courseId: 'react-application-design',
    courseTitle: 'React Application Design',
    moduleTitle: 'Module 1 · Components and JSX',
    dueDate: 'Nov 15, 2026',
    dueLabel: 'Due in 5 days',
    status: 'Pending',
    instructions: 'Create a small component-based interface. Demonstrate props, reusable components and a clear file structure. A ZIP or PDF walkthrough is accepted for this demonstration.',
    acceptedTypes: ['.zip', '.pdf', '.tsx', '.jsx'],
    maxFileSizeMb: 20,
  },
];

export const demoQuizzes: DemoQuiz[] = [
  {
    id: 'javascript-module-quiz',
    title: 'JavaScript Fundamentals Quiz',
    courseId: 'javascript-foundations',
    courseTitle: 'JavaScript Foundations',
    moduleTitle: 'Module 2 · JavaScript Essentials',
    dueDate: 'Nov 12, 2026',
    dueLabel: 'Due in 2 days',
    timeLimitMinutes: 15,
    attemptsAllowed: 2,
    passingScore: 70,
    status: 'Not started',
    questions: [
      {
        id: 'js-q1',
        type: 'single',
        prompt: 'Which keyword declares a block-scoped variable that can be reassigned?',
        options: ['const', 'let', 'static', 'define'],
        correctAnswer: 'let',
        explanation: 'let declares a block-scoped variable and allows its value to be reassigned.',
      },
      {
        id: 'js-q2',
        type: 'multiple',
        prompt: 'Which of these are JavaScript primitive types? Select all that apply.',
        options: ['string', 'number', 'boolean', 'array'],
        correctAnswer: ['string', 'number', 'boolean'],
        explanation: 'string, number and boolean are primitive types. Arrays are objects.',
      },
      {
        id: 'js-q3',
        type: 'single',
        prompt: 'What does an event listener do in the browser?',
        options: [
          'Deletes an HTML element automatically',
          'Waits for an event and runs a callback',
          'Changes CSS without JavaScript',
          'Stops every browser event',
        ],
        correctAnswer: 'Waits for an event and runs a callback',
        explanation: 'An event listener waits for an event such as a click, then calls the supplied function.',
      },
      {
        id: 'js-q4',
        type: 'single',
        prompt: 'What is the output of this code?',
        code: ['const values = [1, 2, 3];', 'console.log(values.length);'],
        options: ['2', '3', '4', 'undefined'],
        correctAnswer: '3',
        explanation: 'The array contains three items, so its length property is 3.',
      },
      {
        id: 'js-q5',
        type: 'short-answer',
        prompt: 'In your own words, explain why addEventListener() is useful.',
        placeholder: 'Write a short explanation…',
        explanation: 'A good answer explains that addEventListener() connects an event to a callback without putting event logic directly in HTML.',
      },
      {
        id: 'js-q6',
        type: 'multiple',
        prompt: 'Which methods create a new array from an existing array? Select all that apply.',
        options: ['map()', 'filter()', 'push()', 'slice()'],
        correctAnswer: ['map()', 'filter()', 'slice()'],
        explanation: 'map(), filter() and slice() return new arrays. push() changes the original array.',
      },
    ],
  },
  {
    id: 'express-middleware-quiz',
    title: 'Express.js & Middleware Quiz',
    courseId: 'node-express-backend',
    courseTitle: 'Node & Express Backend',
    moduleTitle: 'Module 3 · Middleware and APIs',
    dueDate: 'Nov 15, 2026',
    dueLabel: 'Due in 5 days',
    timeLimitMinutes: 12,
    attemptsAllowed: 2,
    passingScore: 70,
    status: 'Not started',
    questions: [
      {
        id: 'express-q1',
        type: 'single',
        prompt: 'What is middleware in an Express application?',
        options: ['A function that can access the request and response cycle', 'A database table', 'A browser-only event', 'A CSS layout rule'],
        correctAnswer: 'A function that can access the request and response cycle',
        explanation: 'Express middleware functions can inspect or change the request/response, end the cycle or pass control onward.',
      },
      {
        id: 'express-q2',
        type: 'short-answer',
        prompt: 'What is the purpose of calling next() in middleware?',
        placeholder: 'Write your answer…',
        explanation: 'next() passes control to the next middleware function or route handler.',
      },
      {
        id: 'express-q3',
        type: 'multiple',
        prompt: 'Which tasks can middleware perform? Select all that apply.',
        options: ['Log requests', 'Check authentication', 'Parse request bodies', 'Render CSS animations'],
        correctAnswer: ['Log requests', 'Check authentication', 'Parse request bodies'],
        explanation: 'Middleware commonly logs requests, checks authentication and parses request data.',
      },
    ],
  },
  {
    id: 'javascript-practice-quiz',
    title: 'JavaScript Practice Quiz',
    courseId: 'javascript-foundations',
    courseTitle: 'JavaScript Foundations',
    moduleTitle: 'Module 1 · JavaScript foundations',
    dueDate: 'Oct 28, 2026',
    dueLabel: 'Completed',
    timeLimitMinutes: 10,
    attemptsAllowed: 2,
    passingScore: 70,
    status: 'Completed',
    previousScore: '8 / 10',
    questions: [],
  },
];

export const recentSubmissions: RecentSubmission[] = [
  {
    id: 'html-css-mini-project',
    title: 'HTML & CSS Mini Project',
    courseTitle: 'Web Development Basics',
    submittedOn: 'Submitted Nov 2, 2026',
    resultLabel: '90 / 100',
    resultTone: 'success',
    type: 'Assignment',
  },
  {
    id: 'javascript-practice-quiz-result',
    title: 'JavaScript Practice Quiz',
    courseTitle: 'JavaScript Foundations',
    submittedOn: 'Submitted Oct 28, 2026',
    resultLabel: '8 / 10',
    resultTone: 'success',
    type: 'Quiz',
  },
  {
    id: 'react-components-review',
    title: 'React Components Assignment',
    courseTitle: 'React Application Design',
    submittedOn: 'Submitted Oct 25, 2026',
    resultLabel: 'Reviewed',
    resultTone: 'neutral',
    type: 'Assignment',
  },
];

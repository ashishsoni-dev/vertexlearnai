import {
  BookOpen,
  BrainCircuit,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  Code2,
  Database,
  Palette,
  NotebookPen,
} from 'lucide-react';

export const learningPaths = [
  { title: 'Development', detail: 'Web, mobile and full-stack', icon: Code2, category: 'Development' },
  { title: 'Artificial Intelligence', detail: 'AI, ML and practical tools', icon: BrainCircuit, category: 'Artificial Intelligence' },
  { title: 'Data & Analytics', detail: 'Python, SQL and insights', icon: Database, category: 'Data & Analytics' },
  { title: 'Design', detail: 'UI, UX and visual thinking', icon: Palette, category: 'Design' },
  { title: 'Business & Career', detail: 'Professional skills and growth', icon: BriefcaseBusiness, category: 'Business & Career' },
];

export const learningBenefits = [
  { icon: BookOpen, title: 'Learn with structure', text: 'Follow organised courses, modules and lessons at a pace that works for you.' },
  { icon: BrainCircuit, title: 'Get course-aware AI support', text: 'Ask questions and explore explanations grounded in the course material.' },
  { icon: NotebookPen, title: 'Practice as you learn', text: 'Use quizzes, assignments, notes and revision tools to strengthen understanding.' },
  { icon: ChartNoAxesCombined, title: 'See your progress', text: 'Keep track of learning activity, completed lessons and milestones.' },
];

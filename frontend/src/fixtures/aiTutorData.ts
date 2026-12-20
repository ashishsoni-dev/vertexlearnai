export type AiTutorMode = 'Beginner' | 'Intermediate' | 'Advanced';

export type AiTutorToolId =
  | 'summary'
  | 'study-plan'
  | 'quiz'
  | 'key-takeaways'
  | 'practice-questions'
  | 'flashcards';

export interface AiTutorTool {
  id: AiTutorToolId;
  title: string;
  description: string;
  icon: 'file-text' | 'calendar-check' | 'clipboard-list' | 'lightbulb' | 'target' | 'layers';
}

export const aiTutorTools: AiTutorTool[] = [
  {
    id: 'quiz',
    title: 'Practice quiz',
    description: 'Review the current topic',
    icon: 'clipboard-list',
  },
  {
    id: 'summary',
    title: 'Lesson summary',
    description: 'Recap the important ideas',
    icon: 'file-text',
  },
  {
    id: 'key-takeaways',
    title: 'Key takeaways',
    description: 'Remember the essentials',
    icon: 'lightbulb',
  },
  {
    id: 'practice-questions',
    title: 'Practice questions',
    description: 'Check your understanding',
    icon: 'target',
  },
  {
    id: 'study-plan',
    title: 'Study plan',
    description: 'Plan your next study steps',
    icon: 'calendar-check',
  },
  {
    id: 'flashcards',
    title: 'Flashcards',
    description: 'Revise with question cards',
    icon: 'layers',
  },
];

export const aiTutorSuggestedPrompts = [
  'Explain the main idea from this module in simple terms.',
  'Give me five practice questions about this topic.',
  'Summarise this module into key points.',
];

export const aiTutorModeDescriptions: Record<AiTutorMode, string> = {
  Beginner: 'Clear explanations with familiar examples',
  Intermediate: 'More detail with practical connections',
  Advanced: 'Deeper concepts and technical reasoning',
};

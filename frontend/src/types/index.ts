export type RoleName = 'student' | 'instructor' | 'admin';
export type ThemeMode = 'dark' | 'light';

export interface RouteLink {
  label: string;
  to: string;
  icon: string;
}

export interface DemoCourse {
  id: string;
  title: string;
  category: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  description: string;
  progress: number;
  lessons: number;
  duration: string;
  instructor: string;
  rating?: number;
  pricingTier: 'Free demo' | 'Paid tier — unavailable in P1';
}

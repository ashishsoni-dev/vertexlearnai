export const ROLE_NAMES = ['student', 'instructor', 'admin'] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

export interface PublicUser {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  role: RoleName;
  roles: RoleName[];
}

export interface AuthContext extends PublicUser {
  tenantId: string;
  sessionId: string;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

/**
 * Access tokens live only in this module's JavaScript memory.
 * Do not add browser storage or persistence to this module.
 */
let accessToken: string | null = null;

export function getMemoryAccessToken(): string | null {
  return accessToken;
}

export function setMemoryAccessToken(token: string): void {
  accessToken = token;
}

export function clearMemoryAccessToken(): void {
  accessToken = null;
}

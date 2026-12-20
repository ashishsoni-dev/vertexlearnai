import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';

const PASSWORD_ROUNDS = 12;
const DUMMY_PASSWORD_HASH = bcrypt.hash(randomBytes(32).toString('hex'), PASSWORD_ROUNDS);

export function passwordByteLength(password: string): number {
  return Buffer.byteLength(password, 'utf8');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, PASSWORD_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string | null): Promise<boolean> {
  const hash = passwordHash ?? await DUMMY_PASSWORD_HASH;
  return bcrypt.compare(password, hash);
}

import argon2 from 'argon2';
import { BackendError } from '@x-nurse/domain';

const argon2id = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0) {
    throw new BackendError('internal', 'password.empty', 'Password must not be empty');
  }
  return argon2.hash(password, argon2id);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return argon2.verify(passwordHash, password);
}

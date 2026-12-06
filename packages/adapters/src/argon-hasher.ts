import type { PasswordHasher } from '@x-nurse/application';
import { hashPassword, verifyPassword } from './passwords';

/** Argon2id password hashing (ASVS V2.4) behind the hasher port. */
export default class ArgonHasher implements PasswordHasher {
  readonly #hash = hashPassword;

  readonly #verify = verifyPassword;

  hash(password: string): Promise<string> {
    return this.#hash(password);
  }

  verify(passwordHash: string, password: string): Promise<boolean> {
    return this.#verify(passwordHash, password);
  }
}

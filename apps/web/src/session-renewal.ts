import type { SessionResponse } from '@x-nurse/contracts';
import { api } from './api';

/**
 * One in-flight renewal for the page. React StrictMode remounts the session provider,
 * and two overlapping renewals of the same cookie revoke the family (002/FR-026).
 */
export default class SessionRenewal {
  static #pending: Promise<SessionResponse> | null = null;

  static run(): Promise<SessionResponse> {
    if (!SessionRenewal.#pending) {
      SessionRenewal.#pending = SessionRenewal.#once().finally(() => {
        SessionRenewal.#pending = null;
      });
    }
    return SessionRenewal.#pending;
  }

  static async #once(): Promise<SessionResponse> {
    await api.session();
    return api.renew();
  }
}

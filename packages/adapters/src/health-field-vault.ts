import { randomBytes } from 'node:crypto';
import { BackendError } from '@x-nurse/domain';
import { openBytes, sealBytes } from './envelope';

const keyIdPattern = /^[a-z0-9][a-z0-9_-]{0,31}$/u;

/**
 * Envelope sealing for one free-text health field at rest (002/T-114, 002/NFR-001; ASVS 1.6.1,
 * 6.1.1, 6.2.4, 6.4.2). Every stored value is `v1.<keyId>.<wrapped data key>.<iv|tag|data>` in
 * base64url: the random data key of the value is wrapped by the master key named by the key id,
 * so a rotation adds a new master key while old values still open. The ring lives in the host
 * secret store and never reaches the database, the logs, or a client response.
 */
export default class HealthFieldVault {
  readonly #keys: Readonly<Record<string, Buffer>>;

  readonly #activeId: string;

  /** @param keys key id to 32-byte master key; the last listed id seals new values. */
  constructor(keys: Readonly<Record<string, Buffer>>) {
    const entries = Object.entries(keys);
    if (entries.length === 0) {
      throw new BackendError('internal', 'config.invalid', 'At least one health field key is required.');
    }
    entries.forEach(([id, key]) => {
      if (!keyIdPattern.test(id)) {
        throw new BackendError('internal', 'config.invalid', `Health field key id "${id}" is invalid.`);
      }
      if (key.length !== 32) {
        throw new BackendError('internal', 'config.invalid', `Health field key "${id}" must be 32 bytes.`);
      }
    });
    this.#keys = Object.freeze({ ...keys });
    const [[activeId]] = entries.slice(-1) as [[string, Buffer]];
    this.#activeId = activeId;
  }

  seal(plaintext: string): string {
    const master = this.#keys[this.#activeId]!;
    const dataKey = randomBytes(32);
    return [
      'v1',
      this.#activeId,
      sealBytes(master, dataKey),
      sealBytes(dataKey, Buffer.from(plaintext, 'utf8')),
    ].join('.');
  }

  /** Opens a sealed value; throws on an unknown format, an unknown key id, or tampered bytes. */
  open(stored: string): string {
    const [version, keyId, wrappedKey, sealed] = stored.split('.');
    if (version !== 'v1' || !keyId || !wrappedKey || !sealed) {
      throw new BackendError('internal', 'vault.unknown_format', 'Health field value has an unknown format.');
    }
    const master = this.#keys[keyId];
    if (!master) {
      throw new BackendError('internal', 'vault.unknown_key', `Health field key "${keyId}" is not in the ring.`);
    }
    return openBytes(openBytes(master, wrappedKey), sealed).toString('utf8');
  }
}

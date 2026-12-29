import type { Clock, FileGrants } from '@x-nurse/application';
import { readFileGrant, signFileGrant } from './file-grant';

/**
 * The download grants of decision 0025 (012/T-005): an HMAC-signed, one-hour ticket bound to the
 * group and the file path, so the download route needs no session and leaks nothing when the
 * ticket is wrong, expired, or copied to another file.
 */
export default class FileGrantIssuer implements FileGrants {
  /** One hour, as decision 0025 sets. */
  static readonly lifetimeMs = 60 * 60 * 1000;

  readonly #secret: string;

  readonly #clock: Clock;

  constructor(secret: string, clock: Clock) {
    this.#secret = secret;
    this.#clock = clock;
  }

  issue(groupId: string, fileId: string): string {
    return signFileGrant({
      groupId,
      path: FileGrantIssuer.path(fileId),
      expiresAt: new Date(this.#clock.now().getTime() + FileGrantIssuer.lifetimeMs),
      secret: this.#secret,
    });
  }

  /**
   * The group a valid grant releases the file to; null for anything malformed, forged, expired,
   * or issued for another file. The payload's group is read before the signature check only to
   * know which group to verify against; the HMAC check is what authorizes.
   */
  verify(token: string, fileId: string): { groupId: string } | null {
    const [body] = token.split('.');
    let payload: { groupId?: unknown };
    try {
      payload = JSON.parse(Buffer.from(body ?? '', 'base64url').toString('utf8')) as {
        groupId?: unknown;
      };
    } catch {
      // Expected: the caller sent a link that is not ours.
      return null;
    }
    const groupId = typeof payload.groupId === 'string' ? payload.groupId : '';
    if (groupId === '') {
      return null;
    }
    const read = readFileGrant(token, groupId, this.#secret, this.#clock.now());
    if (read.status !== 'allowed' || read.path !== FileGrantIssuer.path(fileId)) {
      return null;
    }
    return { groupId };
  }

  /** The route the grant is bound to; a ticket signed for one file opens no other. */
  static path(fileId: string): string {
    return `/v1/app/files/${fileId}`;
  }
}

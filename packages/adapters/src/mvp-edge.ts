/* eslint-disable max-classes-per-file, class-methods-use-this */
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type {
  AccessIssuer,
  AccessReader,
  Clock,
  GoogleVerifier,
  IdSource,
  PasswordHasher,
  TokenCodec,
} from '@x-nurse/application';
import type { Audience } from '@x-nurse/domain';

import { authorizeAccess, signAccessToken } from './access-token';
import { hashPassword, verifyPassword } from './passwords';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class UuidSource implements IdSource {
  next(): string {
    return randomUUID();
  }
}

export class ArgonPasswordHasher implements PasswordHasher {
  hash(password: string): Promise<string> {
    return hashPassword(password);
  }

  verify(passwordHash: string, password: string): Promise<boolean> {
    return verifyPassword(passwordHash, password);
  }
}

export class Sha256Tokens implements TokenCodec {
  newToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}

export class AudienceTokenIssuer implements AccessIssuer {
  constructor(private readonly secret: string, private readonly audience: Audience) {}

  sign(accountId: string, expiresAt: Date): string {
    return signAccessToken({
      accountId,
      audience: this.audience,
      expiresAt,
      secret: this.secret,
    });
  }
}

export class AudienceTokenReader implements AccessReader {
  constructor(private readonly secret: string) {}

  read(token: string, audience: Audience, now: Date): { accountId: string } | null {
    const result = authorizeAccess(token, audience, this.secret, now);
    if (result.status !== 'authorized') {
      return null;
    }
    return { accountId: result.accountId };
  }
}

export class UnavailableGoogle implements GoogleVerifier {
  async verify(idToken: string): Promise<null> {
    if (idToken.length === 0) {
      return null;
    }
    return null;
  }
}

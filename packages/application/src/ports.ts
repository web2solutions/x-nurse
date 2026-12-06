/** Ports of the customer auth use cases (S1). Adapters implement them; tests use the real ones. */

/** How the group records a scheduled dose nobody acted on (001/FR-003). */
export type ConfirmationMode = 'manual' | 'assume';

export type AccountRecord = {
  id: string;
  groupId: string;
  email: string;
  /** The group's time zone and mode (decision 0009), not the device's at sign-up. */
  timeZone: string;
  confirmationMode: ConfirmationMode;
  emailConfirmedAt: Date | null;
  passwordHash: string | null;
};

export type NewAccount = {
  id: string;
  groupId: string;
  email: string;
  timeZone: string;
  passwordHash: string;
};

export type EmailToken = { hash: string; kind: 'confirmation'; expiresAt: Date };

export type SessionRecord = {
  id: string;
  accountId: string;
  familyId: string;
  signedInAt: Date;
  lastUsedAt: Date;
  replacedAt: Date | null;
  revokedAt: Date | null;
};

export type NewSession = {
  id: string;
  accountId: string;
  familyId: string;
  refreshHash: string;
  signedInAt: Date;
  userAgent: string;
};

export interface AuthStore {
  /** Creates the group, the account, its password, and the token in one transaction. */
  createAccount(account: NewAccount, token: EmailToken): Promise<'created' | 'taken'>;
  saveEmailToken(accountId: string, token: EmailToken): Promise<void>;
  findAccountByEmail(email: string): Promise<AccountRecord | null>;
  findAccountById(id: string): Promise<AccountRecord | null>;
  /** Consumes an unexpired confirmation token and confirms its account; false when none. */
  confirmEmail(tokenHash: string, now: Date): Promise<boolean>;
  createSession(session: NewSession): Promise<void>;
  findSessionByRefresh(refreshHash: string): Promise<SessionRecord | null>;
  /** Replaces a session that was not yet replaced; false when another renewal won the race. */
  rotateSession(previousId: string, next: NewSession, now: Date): Promise<boolean>;
  revokeFamily(familyId: string, now: Date): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface IdSource {
  next(): string;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(passwordHash: string, password: string): Promise<boolean>;
}

export interface TokenCodec {
  newToken(): string;
  hash(token: string): string;
}

export interface AccessIssuer {
  sign(accountId: string, expiresAt: Date): string;
}

export interface ConfirmationMailer {
  sendConfirmation(to: string, link: string): Promise<void>;
}

export interface Links {
  confirmation(token: string): string;
}

export type AuthPorts = {
  store: AuthStore;
  clock: Clock;
  ids: IdSource;
  hasher: PasswordHasher;
  tokens: TokenCodec;
  access: AccessIssuer;
  mailer: ConfirmationMailer;
  links: Links;
};

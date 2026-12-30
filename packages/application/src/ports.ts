/** Ports of the customer auth use cases (S1). Adapters implement them; tests use the real ones. */
import type { BreachedPasswords, OperationalLog } from '@x-nurse/domain';

/** How the group records a scheduled dose nobody acted on (001/FR-003). */
export type ConfirmationMode = 'manual' | 'assume';

export type MemberRole = 'owner' | 'dependent' | 'partner' | 'child';

export type AccountRecord = {
  id: string;
  groupId: string;
  email: string;
  /** The group's time zone and mode (decision 0010), not the device's at sign-up. */
  timeZone: string;
  confirmationMode: ConfirmationMode;
  emailConfirmedAt: Date | null;
  passwordHash: string | null;
  /** Google subject when the person signed in with Google (001/FR-001, decision 0038). */
  googleSubject: string | null;
  /** The account's member in its group (decision 0011); null only for a row written by hand. */
  memberId: string | null;
  memberRole: MemberRole | null;
};

export type NewAccount = {
  id: string;
  groupId: string;
  /** The owner member that sign-up creates for the new group (decision 0011). */
  memberId: string;
  email: string;
  timeZone: string;
  passwordHash: string;
  /**
   * The affiliate code of the link the person signed up through (002/FR-020); the commission is
   * created with the account when a known code and a commission amount exist.
   */
  referralCode?: string | null;
};

/** A Google sign-in that creates the account (001/AC-001.2). No password is stored. */
export type NewGoogleAccount = {
  id: string;
  groupId: string;
  memberId: string;
  email: string;
  timeZone: string;
  googleSubject: string;
  now: Date;
  /** The affiliate code of the link the person came through (002/FR-020). */
  referralCode?: string | null;
};

export type EmailToken = {
  hash: string;
  kind: 'confirmation' | 'recovery' | 'email_change';
  expiresAt: Date;
  intendedEmail?: string;
};

export type SessionRecord = {
  id: string;
  accountId: string;
  familyId: string;
  signedInAt: Date;
  lastUsedAt: Date;
  replacedAt: Date | null;
  revokedAt: Date | null;
};

/** One live session of an account, as the account screen lists it (018/FR-001). */
export type ActiveSession = {
  id: string;
  userAgent: string;
  signedInAt: Date;
  lastUsedAt: Date;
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
  findAccountByGoogleSubject(subject: string): Promise<AccountRecord | null>;
  /** Creates a confirmed Google account with no password (001/AC-001.2). */
  createGoogleAccount(account: NewGoogleAccount): Promise<'created' | 'taken'>;
  /**
   * Links a Google subject to an existing account and confirms the e-mail
   * (001/AC-001.2). False when another account already holds that subject.
   */
  linkGoogleSubject(accountId: string, subject: string, now: Date): Promise<boolean>;
  /**
   * Claims an unconfirmed password account for a verified Google identity
   * (001/AC-001.2): drops the unused password, confirms the e-mail, and links
   * the subject so the earlier password cannot take the account.
   */
  claimUnconfirmedWithGoogle(accountId: string, subject: string, now: Date): Promise<boolean>;
  /** Consumes an unexpired confirmation token and confirms its account; false when none. */
  confirmEmail(tokenHash: string, now: Date): Promise<boolean>;
  /**
   * In one transaction (002/FR-004, FR-030): consumes an unexpired recovery token, sets the
   * account's password, and revokes every session of the account. Null when no token matches.
   */
  resetPassword(tokenHash: string, passwordHash: string, now: Date): Promise<AccountRecord | null>;
  /**
   * In one transaction (002/FR-029, FR-030): sets the password of a signed-in account and
   * revokes every session except the keep family's, so the device that made the change stays
   * signed in and every other session must sign in again.
   */
  updatePassword(
    accountId: string,
    passwordHash: string,
    keepFamilyId: string,
    now: Date,
  ): Promise<void>;
  createSession(session: NewSession): Promise<void>;
  findSessionByRefresh(refreshHash: string): Promise<SessionRecord | null>;
  /** Replaces a session that was not yet replaced; false when another renewal won the race. */
  rotateSession(previousId: string, next: NewSession, now: Date): Promise<boolean>;
  revokeFamily(familyId: string, now: Date): Promise<void>;
  /** Live sessions of the account: not replaced, not revoked, inside both lifetime limits. */
  listActiveSessions(accountId: string, now: Date): Promise<ActiveSession[]>;
  /**
   * Revokes the live session family named by one of the account's session ids, including a
   * replaced id of that family. False when the id is missing, foreign, or already ended.
   */
  revokeSession(accountId: string, sessionId: string, now: Date): Promise<boolean>;
  /** Family of one of the account's session ids, including a replaced or revoked row. */
  findSessionFamily(accountId: string, sessionId: string): Promise<string | null>;
  /** Revokes every live session of the account, including the presented one (018/AC-003.1). */
  revokeAccountSessions(accountId: string, now: Date): Promise<void>;
  /**
   * Stores the address waiting for confirmation and drops every open email-change
   * token, so a leftover link cannot confirm a later pending address (002/FR-029).
   * Production starts a change through beginEmailChange.
   */
  savePendingEmail(accountId: string, email: string): Promise<'saved' | 'taken'>;
  /**
   * In one account transaction (002/FR-029): stores the pending address and replaces
   * every email-change token, so two overlapping requests cannot leave a token that
   * names a different address than the pending one.
   */
  beginEmailChange(
    accountId: string,
    email: string,
    token: EmailToken,
    now: Date,
  ): Promise<'saved' | 'taken'>;
  /**
   * Consumes an unexpired email-change token, writes the pending address, and returns the
   * previous address. Null when the token is missing or the new address is taken.
   */
  confirmEmailChange(
    tokenHash: string,
    now: Date,
  ): Promise<{ accountId: string; previousEmail: string; email: string } | null>;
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

export type GoogleIdentity = {
  subject: string;
  email: string;
  /** Unix seconds from the verified ID token. Required for sensitive actions (002/FR-029). */
  issuedAtSeconds?: number;
};

/** Verifies a Google ID token (001/FR-001, decision 0038). */
export interface GoogleIdTokenVerifier {
  verify(idToken: string): Promise<GoogleIdentity | null>;
}

export interface AuthMailer {
  sendConfirmation(to: string, link: string): Promise<void>;
  sendRecovery(to: string, link: string): Promise<void>;
  /** The notice of 002/FR-028: no secret and no link that signs anyone in. */
  sendPasswordChangedNotice(to: string): Promise<void>;
  /** Confirmation of a new address (002/FR-029). */
  sendEmailChangeConfirmation(to: string, link: string): Promise<void>;
  /** Notice to the previous address after the change completes (002/FR-028). */
  sendEmailChangedNotice(to: string): Promise<void>;
  /** Notice after a second-factor enrollment or removal (002/FR-028). */
  sendSecondFactorNotice(to: string, action: 'enrolled' | 'removed'): Promise<void>;
}

export interface Links {
  confirmation(token: string): string;
  recovery(token: string): string;
  emailChange(token: string): string;
}

/** Sink of operational log records (002/FR-032); the container wires the real transport. */
export interface OperationalLogSink {
  write(record: OperationalLog): void;
}

export type AuthPorts = {
  store: AuthStore;
  clock: Clock;
  ids: IdSource;
  hasher: PasswordHasher;
  tokens: TokenCodec;
  access: AccessIssuer;
  mailer: AuthMailer;
  links: Links;
  logs: OperationalLogSink;
  /** Offline refusal list of 002/FR-027; the password never leaves the server. */
  breached: BreachedPasswords;
  /** Null when the host has no Google client id; Google sign-in then refuses. */
  google?: GoogleIdTokenVerifier;
};

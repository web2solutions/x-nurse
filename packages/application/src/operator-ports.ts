/** Ports of operator sign-in (S1 part 2, 003/FR-002). */

export type { HmacSha1 } from '@x-nurse/domain';

export type OperatorRecord = {
  id: string;
  email: string;
  /** Null while an invited operator has not set a password yet (003/FR-004). */
  passwordHash: string | null;
  roles: string[];
  totpSecretSealed: string | null;
  totpLastStep: number | null;
  pendingSecretSealed: string | null;
  pendingExpiresAt: Date | null;
  disabled: boolean;
};

export type OperatorSessionRecord = {
  operatorId: string;
  lastUsedAt: Date;
  ended: boolean;
};

export type OperatorAudit = {
  operatorId: string;
  roles: string[];
  action:
  | 'operator_sign_in'
  | 'operator_second_factor_enrolled'
  | 'operator_second_factor_removed'
  | 'operator_sign_out'
  | 'operator_invite_accepted';
  result: 'allowed' | 'rejected';
  origin: string;
  at: Date;
};

export type FactorRemoval = {
  operatorId: string;
  tokenHash: string;
  passwordHash: string;
  secret: string;
  step: number;
  now: Date;
  origin: string;
};

export interface OperatorStore {
  /** Only the backoffice store supports optional factors. */
  removeFactor?(input: FactorRemoval): Promise<boolean>;
  findByEmail(email: string): Promise<OperatorRecord | null>;
  findByPendingTicket(ticketHash: string): Promise<OperatorRecord | null>;
  findById(id: string): Promise<OperatorRecord | null>;
  savePending(
    operatorId: string,
    secretSealed: string,
    ticketHash: string,
    expiresAt: Date,
  ): Promise<void>;
  /** Consume the live challenge and revoke previous sessions atomically. */
  enroll(input: {
    operatorId: string;
    ticketHash: string;
    secretSealed: string;
    step: number;
    now: Date;
  }): Promise<boolean>;
  /** A step is valid only for the same factor that supplied the code. */
  useStep(operatorId: string, step: number, secretSealed: string): Promise<boolean>;
  createSession(
    tokenHash: string,
    operator: OperatorRecord,
    now: Date,
    renewalHash?: string,
  ): Promise<boolean>;
  findSession(tokenHash: string): Promise<OperatorSessionRecord | null>;
  /** Backoffice renewal (003/FR-033). Professional store keeps no renewal hash. */
  findRenewal?(
    renewalHash: string,
  ): Promise<(OperatorSessionRecord & { tokenHash: string; sessionId: string }) | null>;
  /** A replaced renewal hash. Presenting it ends that sign-in (002/FR-026). */
  findSpentRenewal?(
    renewalHash: string,
  ): Promise<{ sessionId: string } | null>;
  rotateRenewal?(
    renewalHash: string,
    nextTokenHash: string,
    nextRenewalHash: string,
    now: Date,
  ): Promise<boolean>;
  endSessionById?(sessionId: string, now: Date): Promise<void>;
  touchSession(tokenHash: string, now: Date): Promise<void>;
  endSession(tokenHash: string, now: Date): Promise<void>;
  audit(entry: OperatorAudit): Promise<void>;
}

/** Seals and opens second-factor secrets with an authenticated cipher. */
export interface SecretBox {
  seal(plain: string): string;
  open(sealed: string): string;
}

/** One operator as the super admin sees it (003/FR-004): never a password or a secret. */
export type OperatorListing = {
  id: string;
  email: string;
  roles: string[];
  /** `invited`: no password yet; `disabled`: deactivated; `active` otherwise. */
  status: 'active' | 'invited' | 'disabled';
  secondFactor: boolean;
  createdAt: Date;
  inviteExpiresAt: Date | null;
};

/** The outcome of a change the last-super-admin rule can refuse (003/AC-004.1). */
export type OperatorChange = 'saved' | 'not_found' | 'last_super_admin';

/** Operator administration on the store (003/FR-004), always as app_auth. */
export interface OperatorDirectory {
  list(): Promise<OperatorListing[]>;
  find(id: string): Promise<OperatorListing | null>;
  /** Creates the invited operator; `taken` when the e-mail already belongs to an operator. */
  invite(input: {
    id: string; email: string; roles: string[]; tokenHash: string; expiresAt: Date;
  }): Promise<'created' | 'taken'>;
  /** Replaces the invite token of an operator that has no password yet. */
  renewInvite(id: string, tokenHash: string, expiresAt: Date): Promise<boolean>;
  setRoles(id: string, roles: string[]): Promise<OperatorChange>;
  /** Deactivates (and ends every session) or reactivates; `at` null reactivates. */
  setDisabled(id: string, at: Date | null): Promise<OperatorChange>;
  /** Sets the password of a live invite and clears it, in one statement. */
  acceptInvite(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<{ id: string; roles: string[] } | null>;
}

/** Sends the operator invite (003/FR-004); the link carries the single-use token. */
export interface OperatorInviteMailer {
  sendOperatorInvite(to: string, link: string): Promise<void>;
}

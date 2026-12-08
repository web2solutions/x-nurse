/** Ports of operator sign-in (S1 part 2, 003/FR-002). */

export type { HmacSha1 } from '@x-nurse/domain';

export type OperatorRecord = {
  id: string;
  email: string;
  passwordHash: string;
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
  action: 'operator_sign_in' | 'operator_second_factor_enrolled' | 'operator_sign_out';
  result: 'allowed' | 'rejected';
  origin: string;
  at: Date;
};

export interface OperatorStore {
  findByEmail(email: string): Promise<OperatorRecord | null>;
  findByPendingTicket(ticketHash: string): Promise<OperatorRecord | null>;
  findById(id: string): Promise<OperatorRecord | null>;
  savePending(
    operatorId: string,
    secretSealed: string,
    ticketHash: string,
    expiresAt: Date,
  ): Promise<void>;
  /** Stores the second factor and clears the pending enrollment, in one statement. */
  enroll(operatorId: string, secretSealed: string, step: number): Promise<void>;
  /** Moves the last accepted step forward; false when the step was already used. */
  useStep(operatorId: string, step: number): Promise<boolean>;
  createSession(tokenHash: string, operatorId: string, now: Date): Promise<void>;
  findSession(tokenHash: string): Promise<OperatorSessionRecord | null>;
  touchSession(tokenHash: string, now: Date): Promise<void>;
  endSession(tokenHash: string, now: Date): Promise<void>;
  audit(entry: OperatorAudit): Promise<void>;
}

/** Seals and opens second-factor secrets with an authenticated cipher. */
export interface SecretBox {
  seal(plain: string): string;
  open(sealed: string): string;
}

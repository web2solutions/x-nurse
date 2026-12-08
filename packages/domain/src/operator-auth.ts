import TotpVerifier, { type HmacSha1 } from './totp';

export type OperatorAccount = {
  id: string;
  email: string;
  passwordHash: string;
  totpSecret: string | null;
};

export type OperatorStore = {
  create(account: OperatorAccount): Promise<void>;
  findByEmail(email: string): Promise<OperatorAccount | null>;
  findById(id: string): Promise<OperatorAccount | null>;
  save(account: OperatorAccount): Promise<void>;
};

export type OperatorDeps = {
  store: OperatorStore;
  clock: { now(): Date };
  verifyPassword(passwordHash: string, password: string): Promise<boolean>;
  signAccess(operatorId: string, expiresAt: Date): string;
  hmacSha1: HmacSha1;
};

const accessTtlMs = 15 * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type OperatorSignIn =
  | { status: 'signed_in'; accessToken: string; accessExpiresAt: Date }
  | { status: 'totp_required' }
  | { status: 'rejected' };

export async function signInOperator(
  deps: OperatorDeps,
  input: { email: string; password: string; totpCode?: string },
): Promise<OperatorSignIn> {
  const operator = await deps.store.findByEmail(normalizeEmail(input.email));
  if (!operator) {
    return { status: 'rejected' };
  }
  const matches = await deps.verifyPassword(operator.passwordHash, input.password);
  if (!matches) {
    return { status: 'rejected' };
  }
  if (operator.totpSecret) {
    if (!input.totpCode) {
      return { status: 'totp_required' };
    }
    const totp = new TotpVerifier(deps.hmacSha1);
    if (!await totp.matches(operator.totpSecret, input.totpCode, deps.clock.now())) {
      return { status: 'rejected' };
    }
  }
  const accessExpiresAt = new Date(deps.clock.now().getTime() + accessTtlMs);
  return {
    status: 'signed_in',
    accessToken: deps.signAccess(operator.id, accessExpiresAt),
    accessExpiresAt,
  };
}

export async function enableOperatorTotp(
  deps: OperatorDeps,
  operatorId: string,
): Promise<{ status: 'enabled'; secret: string } | { status: 'rejected' }> {
  const operator = await deps.store.findById(operatorId);
  if (!operator) {
    return { status: 'rejected' };
  }
  const secret = TotpVerifier.generateSecret();
  await deps.store.save({ ...operator, totpSecret: secret });
  return { status: 'enabled', secret };
}

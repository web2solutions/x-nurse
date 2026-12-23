export type CustomerAccount = {
  id: string;
  email: string;
  passwordHash: string | null;
  emailConfirmed: boolean;
  googleSubject: string | null;
  groupId: string;
  timeZone: string;
  confirmationMode: 'manual';
};

export type StoredToken = {
  hash: string;
  accountId: string;
  kind: 'confirmation' | 'recovery' | 'refresh';
  expiresAt: Date;
};

export type CustomerStore = {
  createAccount(account: CustomerAccount): Promise<void>;
  findAccountByEmail(email: string): Promise<CustomerAccount | null>;
  findAccountById(id: string): Promise<CustomerAccount | null>;
  findAccountByGoogleSubject(subject: string): Promise<CustomerAccount | null>;
  saveAccount(account: CustomerAccount): Promise<void>;
  saveToken(token: StoredToken): Promise<void>;
  findToken(hash: string, kind: StoredToken['kind']): Promise<StoredToken | null>;
  deleteToken(hash: string): Promise<void>;
  deleteTokensForAccount(accountId: string, kind: StoredToken['kind']): Promise<void>;
};

export type AuthDeps = {
  store: CustomerStore;
  clock: { now(): Date };
  ids: { next(): string };
  hashPassword(password: string): Promise<string>;
  verifyPassword(passwordHash: string, password: string): Promise<boolean>;
  hashToken(token: string): string;
  newToken(): string;
  signAccess(accountId: string, groupId: string, expiresAt: Date): string;
  mailer: {
    sendConfirmation(to: string, link: string): Promise<void>;
    sendRecovery(to: string, link: string): Promise<void>;
  };
  google: {
    verify(idToken: string): Promise<{ subject: string; email: string } | null>;
  };
  links: {
    confirmation(token: string): string;
    recovery(token: string): string;
  };
};

export type ConfirmationRequired = { status: 'confirmation_required' };
export type Rejected = { status: 'rejected' };
export type SignedIn = {
  status: 'signed_in';
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
};

const accessTtlMs = 15 * 60 * 1000;
const refreshTtlMs = 30 * 24 * 60 * 60 * 1000;
const emailTokenTtlMs = 24 * 60 * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function addMs(now: Date, ms: number): Date {
  return new Date(now.getTime() + ms);
}

async function issueSession(deps: AuthDeps, account: CustomerAccount): Promise<SignedIn> {
  const now = deps.clock.now();
  const accessExpiresAt = addMs(now, accessTtlMs);
  const refreshToken = deps.newToken();
  await deps.store.saveToken({
    hash: deps.hashToken(refreshToken),
    accountId: account.id,
    kind: 'refresh',
    expiresAt: addMs(now, refreshTtlMs),
  });
  return {
    status: 'signed_in',
    accessToken: deps.signAccess(account.id, account.groupId, accessExpiresAt),
    refreshToken,
    accessExpiresAt,
  };
}

async function saveEmailToken(
  deps: AuthDeps,
  accountId: string,
  kind: 'confirmation' | 'recovery',
): Promise<string> {
  const token = deps.newToken();
  await deps.store.saveToken({
    hash: deps.hashToken(token),
    accountId,
    kind,
    expiresAt: addMs(deps.clock.now(), emailTokenTtlMs),
  });
  return token;
}

export async function registerEmail(
  deps: AuthDeps,
  input: { email: string; password: string; timeZone: string },
): Promise<ConfirmationRequired | Rejected> {
  const email = normalizeEmail(input.email);
  if (!email.includes('@') || input.password.length === 0 || input.timeZone.length === 0) {
    return { status: 'rejected' };
  }
  if (await deps.store.findAccountByEmail(email)) {
    return { status: 'rejected' };
  }
  const account: CustomerAccount = {
    id: deps.ids.next(),
    email,
    passwordHash: await deps.hashPassword(input.password),
    emailConfirmed: false,
    googleSubject: null,
    groupId: deps.ids.next(),
    timeZone: input.timeZone,
    confirmationMode: 'manual',
  };
  await deps.store.createAccount(account);
  const token = await saveEmailToken(deps, account.id, 'confirmation');
  await deps.mailer.sendConfirmation(email, deps.links.confirmation(token));
  return { status: 'confirmation_required' };
}

export async function confirmEmail(
  deps: AuthDeps,
  token: string,
): Promise<{ status: 'confirmed' } | Rejected> {
  const stored = await deps.store.findToken(deps.hashToken(token), 'confirmation');
  if (!stored || stored.expiresAt.getTime() <= deps.clock.now().getTime()) {
    return { status: 'rejected' };
  }
  const account = await deps.store.findAccountById(stored.accountId);
  if (!account) {
    return { status: 'rejected' };
  }
  await deps.store.saveAccount({ ...account, emailConfirmed: true });
  await deps.store.deleteToken(stored.hash);
  return { status: 'confirmed' };
}

export async function signInWithPassword(
  deps: AuthDeps,
  input: { email: string; password: string },
): Promise<SignedIn | ConfirmationRequired | Rejected> {
  const account = await deps.store.findAccountByEmail(normalizeEmail(input.email));
  if (!account?.passwordHash) {
    return { status: 'rejected' };
  }
  const matches = await deps.verifyPassword(account.passwordHash, input.password);
  if (!matches) {
    return { status: 'rejected' };
  }
  if (!account.emailConfirmed) {
    return { status: 'confirmation_required' };
  }
  return issueSession(deps, account);
}

export async function signInWithGoogle(
  deps: AuthDeps,
  idToken: string,
): Promise<SignedIn | Rejected> {
  const identity = await deps.google.verify(idToken);
  if (!identity) {
    return { status: 'rejected' };
  }
  const email = normalizeEmail(identity.email);
  const existing = await deps.store.findAccountByGoogleSubject(identity.subject)
    ?? await deps.store.findAccountByEmail(email);
  if (!existing) {
    const account: CustomerAccount = {
      id: deps.ids.next(),
      email,
      passwordHash: null,
      emailConfirmed: true,
      googleSubject: identity.subject,
      groupId: deps.ids.next(),
      timeZone: 'UTC',
      confirmationMode: 'manual',
    };
    await deps.store.createAccount(account);
    return issueSession(deps, account);
  }
  const confirmed: CustomerAccount = {
    ...existing,
    email,
    emailConfirmed: true,
    googleSubject: identity.subject,
    passwordHash: existing.emailConfirmed ? existing.passwordHash : null,
  };
  await deps.store.saveAccount(confirmed);
  return issueSession(deps, confirmed);
}

export async function refreshSession(
  deps: AuthDeps,
  refreshToken: string,
): Promise<SignedIn | Rejected> {
  const stored = await deps.store.findToken(deps.hashToken(refreshToken), 'refresh');
  if (!stored || stored.expiresAt.getTime() <= deps.clock.now().getTime()) {
    return { status: 'rejected' };
  }
  const account = await deps.store.findAccountById(stored.accountId);
  if (!account?.emailConfirmed) {
    return { status: 'rejected' };
  }
  await deps.store.deleteToken(stored.hash);
  return issueSession(deps, account);
}

export async function signOut(deps: AuthDeps, refreshToken: string): Promise<void> {
  await deps.store.deleteToken(deps.hashToken(refreshToken));
}

export async function requestPasswordRecovery(deps: AuthDeps, email: string): Promise<void> {
  const account = await deps.store.findAccountByEmail(normalizeEmail(email));
  if (!account?.passwordHash) {
    return;
  }
  const token = await saveEmailToken(deps, account.id, 'recovery');
  await deps.mailer.sendRecovery(account.email, deps.links.recovery(token));
}

export async function resetPassword(
  deps: AuthDeps,
  input: { token: string; password: string },
): Promise<{ status: 'reset' } | Rejected> {
  if (input.password.length === 0) {
    return { status: 'rejected' };
  }
  const stored = await deps.store.findToken(deps.hashToken(input.token), 'recovery');
  if (!stored || stored.expiresAt.getTime() <= deps.clock.now().getTime()) {
    return { status: 'rejected' };
  }
  const account = await deps.store.findAccountById(stored.accountId);
  if (!account) {
    return { status: 'rejected' };
  }
  await deps.store.saveAccount({
    ...account,
    passwordHash: await deps.hashPassword(input.password),
  });
  await deps.store.deleteToken(stored.hash);
  await deps.store.deleteTokensForAccount(account.id, 'refresh');
  return { status: 'reset' };
}

export async function changePassword(
  deps: AuthDeps,
  input: { accountId: string; currentPassword: string; nextPassword: string },
): Promise<{ status: 'changed' } | Rejected> {
  if (input.nextPassword.length === 0) {
    return { status: 'rejected' };
  }
  const account = await deps.store.findAccountById(input.accountId);
  if (!account?.passwordHash) {
    return { status: 'rejected' };
  }
  const matches = await deps.verifyPassword(account.passwordHash, input.currentPassword);
  if (!matches) {
    return { status: 'rejected' };
  }
  await deps.store.saveAccount({
    ...account,
    passwordHash: await deps.hashPassword(input.nextPassword),
  });
  await deps.store.deleteTokensForAccount(account.id, 'refresh');
  return { status: 'changed' };
}

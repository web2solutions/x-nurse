import { createHash, createHmac, randomBytes } from 'node:crypto';
// The panel is built from the repository alone, where no package is installed.
// eslint-disable-next-line import/no-relative-packages
import TotpVerifier from '../../../packages/domain/src/totp.ts';
import Devices, {
  type Added, type Device, type DeviceStore, type Signed,
} from './devices.ts';

export type Account = { email: string; passwordHash: string; secret: string };

/** What `xnurse-panel-link` writes: who may create the account, and until when. */
export type Invite = { email: string; token: string; until: number };

/** Where the panel keeps what must survive a restart. */
export type Store = DeviceStore & {
  account: () => Account | null;
  save: (account: Account) => void;
  invite: () => Invite | null;
  forgetInvite: () => void;
  /** The last code that was accepted: a restart must not accept it again. */
  step: () => number;
  saveStep: (step: number) => void;
};

type Ports = {
  store: Store;
  /** The address of the panel, which a device signs (047/AC-003.2). */
  origin: string;
  hash: (password: string) => Promise<string>;
  verify: (password: string, hash: string) => Promise<boolean>;
  now: () => number;
};

export type Refusal =
  | 'refused' | 'locked' | 'busy' | 'unset' | 'email' | 'short' | 'different' | 'ended'
  | 'late' | 'full' | 'known';
export type Entry = { status: 'open'; token: string } | { status: Refusal };
export type Asked = { status: 'ask'; question: string } | { status: Refusal };
export type Pairing = { status: 'pair'; ticket: string; email: string; secret: string };

const minute = 60_000;
const idleMs = 30 * minute;
const longestMs = 12 * 60 * minute;
const lockMs = 15 * minute;
const pairMs = 10 * minute;
const tries = 5;
const waiting = 4;
const remembered = 10_000;

export const shortestPassword = 14;

export const codes = new TotpVerifier(async (key, message) => (
  createHmac('sha1', key).update(message).digest()
));

const digest = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The one account of the panel (035/AC-017.1, AC-017.2): entry, session, creation, and changes. */
export default class Access {
  readonly #ports: Ports;

  readonly #devices: Devices;

  /** `device` is the one that opened the session, or null when the password did. */
  readonly #sessions = new Map<string, {
    began: number; seen: number; account: string; device: string | null;
  }>();

  readonly #failures = new Map<string, { count: number; until: number }>();

  /** An account that waits for the first code of its phone. One owner, so one is enough. */
  #pending: {
    ticket: string; until: number; account: Account; invite: string | null;
  } | null = null;

  #verifying = 0;

  constructor(ports: Ports) {
    this.#ports = ports;
    this.#devices = new Devices(ports.store, ports.origin, ports.now);
  }

  async enter(address: string, email: string, password: string, code: string): Promise<Entry> {
    const proof = await this.#prove(address, email, password, code);
    return typeof proof === 'string' ? { status: proof } : this.#begin(proof);
  }

  get devices(): readonly Device[] {
    return this.#devices.list;
  }

  /** What a device signs to enter. It is the same with and without devices (047/AC-001.3). */
  ask(address: string): Asked {
    return this.locked(address) ? { status: 'locked' }
      : { status: 'ask', question: this.#devices.ask('webauthn.get', address) };
  }

  /** 047/FR-001: the device checked the person. Its refusals count with those of the password. */
  enterByDevice(address: string, signed: Signed): Entry {
    const account = this.#ports.store.account();
    if (account === null) {
      return { status: 'unset' };
    }
    if (this.locked(address)) {
      return { status: 'locked' };
    }
    const found = this.#devices.check(signed);
    if (found === 'late') {
      return { status: 'late' };
    }
    if (found === 'refused') {
      this.#failed(address);
      return { status: this.locked(address) ? 'locked' : 'refused' };
    }
    this.#failures.delete(address);
    return this.#begin(account, found.id);
  }

  /** The first step of a new device: the password and a new code (047/FR-002). */
  async askDevice(address: string, token: string, password: string, code: string): Promise<Asked> {
    const account = this.#ports.store.account();
    const proof = await this.#prove(address, account?.email ?? '', password, code);
    return typeof proof === 'string' ? { status: proof }
      : { status: 'ask', question: this.#devices.ask('webauthn.create', address, digest(token)) };
  }

  /** The second step. Only the session that proved the password ends it. */
  addDevice(token: string, added: Added): Refusal | 'added' {
    return this.#devices.add(added, digest(token));
  }

  /** The device opens nothing more, and the sessions that it opened end (047/AC-004.1). */
  removeDevice(id: string): Device | null {
    const removed = this.#devices.remove(id);
    if (removed) {
      this.#sessions.forEach(({ device }, name) => {
        if (device === id) {
          this.#sessions.delete(name);
        }
      });
    }
    return removed;
  }

  /** The first step of a new account: the link proves who the person is. */
  async create(
    address: string,
    token: string,
    password: string,
    again: string,
  ): Promise<Pairing | { status: Refusal }> {
    const invite = this.#ports.store.invite();
    if (this.locked(address)) {
      return { status: 'locked' };
    }
    if (invite === null || invite.until < this.#ports.now() || invite.token !== digest(token)) {
      this.#failed(address);
      return { status: 'ended' };
    }
    const wrong = Access.#badPassword(password, again);
    if (wrong) {
      return { status: wrong };
    }
    return this.#pair({
      email: invite.email, passwordHash: await this.#ports.hash(password),
    }, invite.token);
  }

  /** The first step of another phone. The present one works until the new one gives a code. */
  async changePhone(
    address: string,
    password: string,
    code: string,
  ): Promise<Pairing | { status: Refusal }> {
    const account = this.#ports.store.account();
    const proof = await this.#prove(address, account?.email ?? '', password, code);
    return typeof proof === 'string' ? { status: proof } : this.#pair(proof, null);
  }

  /** The second step of both: a code proves that the phone has the key. */
  async pair(address: string, ticket: string, code: string): Promise<Entry | Pairing> {
    const found = this.#pending;
    if (found === null || found.until < this.#ports.now() || found.ticket !== ticket
      || this.locked(address)) {
      return { status: 'ended' };
    }
    const step = await this.#fresh(found.account.secret, code);
    if (step === null) {
      this.#failed(address);
      const { email, secret } = found.account;
      return {
        status: 'pair', ticket, email, secret,
      };
    }
    // Another link, asked in the meantime, wins over this one.
    if (this.#pending !== found
      || (found.invite !== null && this.#ports.store.invite()?.token !== found.invite)) {
      return { status: 'ended' };
    }
    this.#pending = null;
    if (found.invite !== null) {
      this.#ports.store.forgetInvite();
      // An account made again trusts no former device (047/AC-005.2).
      this.#ports.store.saveDevices([]);
    }
    this.#ports.store.saveStep(step);
    this.#ports.store.save(found.account);
    return this.#begin(found.account);
  }

  /** Another e-mail, another password, or both. Every other session ends. */
  async change(address: string, input: {
    email: string; password: string; again: string; current: string; code: string;
  }): Promise<Entry> {
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/u.test(email) || email.length > 254) {
      return { status: 'email' };
    }
    const wrong = input.password === '' ? null : Access.#badPassword(input.password, input.again);
    if (wrong) {
      return { status: wrong };
    }
    const account = this.#ports.store.account();
    const proof = await this.#prove(address, account?.email ?? '', input.current, input.code);
    if (typeof proof === 'string') {
      return { status: proof };
    }
    const next = {
      ...proof,
      email,
      passwordHash: input.password === '' ? proof.passwordHash
        : await this.#ports.hash(input.password),
    };
    this.#ports.store.save(next);
    return this.#begin(next);
  }

  /** Whether the session is open. What the person does keeps it open, and not the page alone. */
  open(token: string | null, active: boolean): boolean {
    const name = token === null ? '' : digest(token);
    const session = this.#sessions.get(name);
    const account = this.#ports.store.account();
    if (!session || account === null) {
      return false;
    }
    const now = this.#ports.now();
    if (now - session.seen > idleMs || now - session.began > longestMs
      || session.account !== Access.#print(account)) {
      this.#sessions.delete(name);
      return false;
    }
    if (active) {
      session.seen = now;
    }
    return true;
  }

  leave(token: string | null): void {
    if (token !== null) {
      this.#sessions.delete(digest(token));
    }
  }

  locked(address: string): boolean {
    const found = this.#failures.get(address);
    if (found && found.until <= this.#ports.now()) {
      this.#failures.delete(address);
      return false;
    }
    return (found?.count ?? 0) >= tries;
  }

  async #prove(
    address: string,
    email: string,
    password: string,
    code: string,
  ): Promise<Account | Refusal> {
    const account = this.#ports.store.account();
    if (account === null) {
      return 'unset';
    }
    if (this.locked(address)) {
      return 'locked';
    }
    // Each check of a password takes 64 MB on purpose, so only a few run together.
    if (this.#verifying >= waiting) {
      return 'busy';
    }
    this.#verifying += 1;
    try {
      const [known, step] = await Promise.all([
        this.#ports.verify(password, account.passwordHash).catch(() => false),
        this.#fresh(account.secret, code),
      ]);
      // All are checked before the answer, which does not say which one was wrong.
      if (!known || email.trim().toLowerCase() !== account.email
        || step === null || step <= this.#ports.store.step()) {
        this.#failed(address);
        return this.locked(address) ? 'locked' : 'refused';
      }
      this.#ports.store.saveStep(step);
      this.#failures.delete(address);
      return account;
    } finally {
      this.#verifying -= 1;
    }
  }

  #pair(account: Omit<Account, 'secret'>, invite: string | null): Pairing {
    const ticket = randomBytes(32).toString('base64url');
    const secret = TotpVerifier.generateSecret();
    this.#pending = {
      ticket, until: this.#ports.now() + pairMs, account: { ...account, secret }, invite,
    };
    return {
      status: 'pair', ticket, email: account.email, secret,
    };
  }

  #begin(account: Account, device: string | null = null): Entry {
    const token = randomBytes(32).toString('base64url');
    const now = this.#ports.now();
    this.#sessions.forEach(({ began, seen }, name) => {
      if (now - seen > idleMs || now - began > longestMs) {
        this.#sessions.delete(name);
      }
    });
    this.#sessions.set(digest(token), {
      began: now, seen: now, account: Access.#print(account), device,
    });
    return { status: 'open', token };
  }

  #failed(address: string): void {
    const count = (this.#failures.get(address)?.count ?? 0) + 1;
    // The oldest goes first, so that a flood of addresses does not take the memory.
    this.#failures.delete(address);
    if (this.#failures.size >= remembered) {
      this.#failures.delete(this.#failures.keys().next().value!);
    }
    this.#failures.set(address, { count, until: this.#ports.now() + lockMs });
  }

  async #fresh(secret: string, code: string): Promise<number | null> {
    return /^\d{6}$/u.test(code)
      ? codes.matchingStep(secret, code, new Date(this.#ports.now()))
      : null;
  }

  static #badPassword(password: string, again: string): 'short' | 'different' | null {
    if (password.length < shortestPassword || new Set(password).size < 6) {
      return 'short';
    }
    return password === again ? null : 'different';
  }

  /** A new e-mail, password, or phone ends every session. */
  static #print({ email, passwordHash, secret }: Account): string {
    return digest(`${email} ${passwordHash} ${secret}`);
  }
}

/** An IPv6 visitor owns a whole /64, so the first four groups name it, as in nginx. */
export function visitor(address: string): string {
  if (!address.includes(':')) {
    return address;
  }
  const [head = '', tail] = address.split('::');
  const first = head.split(':').filter(Boolean);
  const last = (tail ?? '').split(':').filter(Boolean);
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - first.length - last.length);
  return [...first, ...Array<string>(zeros).fill('0'), ...last].slice(0, 4).join(':');
}

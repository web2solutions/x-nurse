import {
  createHash, createPublicKey, randomBytes, verify, type KeyObject,
} from 'node:crypto';

/** A phone or computer that checks the person, and then signs (047). The key is the public half. */
export type Device = {
  id: string;
  name: string;
  /** The public key, as SPKI in base64url. */
  key: string;
  /** How often the device says that it signed. Many always say zero. */
  count: number;
  added: number;
  used: number | null;
};

export type DeviceStore = {
  devices: () => readonly Device[];
  saveDevices: (devices: readonly Device[]) => void;
};

/** What the browser sends, each part in base64url. */
export type Answer = { id: string; client: string; data: string };
export type Signed = Answer & { signature: string };
export type Added = Answer & { name: string; key: string };

type Purpose = 'webauthn.create' | 'webauthn.get';
type Question = { purpose: Purpose; until: number; address: string; session: string };
type Read = { problem: 'late' | 'refused' } | { problem: null; data: Buffer; client: Buffer };

export const mostDevices = 10;
const aliveMs = 2 * 60_000;
const mostQuestions = 1000;
const mostOfAddress = 5;
const longestName = 60;

/** One of the eight flags of an answer. */
const flag = (data: Buffer, bit: number): boolean => Math.floor(data[32]! / 2 ** bit) % 2 === 1;
const sha256 = (value: string | Buffer): Buffer => createHash('sha256').update(value).digest();
const bytes = (text: string): Buffer => Buffer.from(text, 'base64url');

/** A key on the curve P-256, an Ed25519 key, or an RSA key of 2048 bits or more. */
function keyOf(text: string): KeyObject | null {
  try {
    const key = createPublicKey({ key: bytes(text), format: 'der', type: 'spki' });
    const { namedCurve, modulusLength = 0 } = key.asymmetricKeyDetails ?? {};
    const known = (key.asymmetricKeyType === 'ec' && namedCurve === 'prime256v1')
      || key.asymmetricKeyType === 'ed25519'
      || (key.asymmetricKeyType === 'rsa' && modulusLength >= 2048);
    return known ? key : null;
  } catch {
    return null;
  }
}

/**
 * The devices of the owner, and the questions that they sign (047/FR-001 to FR-004). Nothing here
 * knows who asks: `Access` counts the attempts and opens the session.
 */
export default class Devices {
  readonly #store: DeviceStore;

  readonly #origin: string;

  readonly #now: () => number;

  readonly #questions = new Map<string, Question>();

  constructor(store: DeviceStore, origin: string, now: () => number) {
    this.#store = store;
    this.#origin = origin;
    this.#now = now;
  }

  get list(): readonly Device[] {
    return this.#store.devices();
  }

  /** A value to sign, once. A flood from one address takes only its own questions (NFR-004). */
  ask(purpose: Purpose, address: string, session = ''): string {
    const now = this.#now();
    this.#questions.forEach(({ until }, value) => {
      if (until <= now) this.#questions.delete(value);
    });
    const names = [...this.#questions];
    const own = names.filter(([, question]) => question.address === address);
    // A map keeps the order, so the first is the oldest.
    const leaves = (own.length >= mostOfAddress && own[0])
      || (names.length >= mostQuestions && names[0]);
    if (leaves) this.#questions.delete(leaves[0]);
    const value = randomBytes(32).toString('base64url');
    this.#questions.set(value, {
      purpose, until: now + aliveMs, address, session,
    });
    return value;
  }

  /** Keeps a new device. Who asks has already proved the password and the code (FR-002). */
  add(answer: Added, session: string): 'added' | 'late' | 'refused' | 'full' | 'known' {
    const read = this.#read('webauthn.create', answer, session);
    if (read.problem) {
      return read.problem;
    }
    const { data } = read;
    // After the flags and the count: 16 bytes of the maker, the length of the id, and the id.
    const length = data.length >= 55 ? data.readUInt16BE(53) : 0;
    const id = data.subarray(55, 55 + length);
    const name = answer.name.replace(/\s+/gu, ' ').trim().slice(0, longestName);
    // Bit 6 says that the data has a new key.
    if (length === 0 || !flag(data, 6) || !id.equals(bytes(answer.id))
      || name === '' || keyOf(answer.key) === null) {
      return 'refused';
    }
    const devices = this.list;
    if (devices.some((device) => device.id === id.toString('base64url'))) {
      return 'known';
    }
    if (devices.length >= mostDevices) {
      return 'full';
    }
    this.#store.saveDevices([...devices, {
      id: id.toString('base64url'),
      name,
      key: bytes(answer.key).toString('base64url'),
      count: data.readUInt32BE(33),
      added: this.#now(),
      used: null,
    }]);
    return 'added';
  }

  /** The device that signed, or why the answer opens nothing (FR-003). */
  check(answer: Signed): Device | 'late' | 'refused' {
    const read = this.#read('webauthn.get', answer, '');
    if (read.problem) {
      return read.problem;
    }
    const { data, client } = read;
    const devices = this.list;
    const device = devices.find(({ id }) => id === answer.id);
    const key = device ? keyOf(device.key) : null;
    if (!device || !key) {
      return 'refused';
    }
    const signed = Buffer.concat([data, sha256(client)]);
    const digest = key.asymmetricKeyType === 'ed25519' ? null : 'sha256';
    const count = data.readUInt32BE(33);
    // A count that does not grow means that another device has the same key.
    if (!Devices.#signed(digest, signed, key, bytes(answer.signature))
      || ((count > 0 || device.count > 0) && count <= device.count)) {
      return 'refused';
    }
    const next = { ...device, count, used: this.#now() };
    this.#store.saveDevices(devices.map((each) => (each === device ? next : each)));
    return next;
  }

  remove(id: string): Device | null {
    const found = this.list.find((device) => device.id === id) ?? null;
    if (found) {
      this.#store.saveDevices(this.list.filter((device) => device.id !== id));
    }
    return found;
  }

  /** The common part of both answers. The question leaves first, so no answer is read twice. */
  #read(purpose: Purpose, answer: Answer, session: string): Read {
    const client = bytes(answer.client);
    let said: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
    try {
      said = Object(JSON.parse(client.toString('utf8'))) as typeof said;
    } catch {
      return { problem: 'refused' };
    }
    const value = typeof said.challenge === 'string' ? said.challenge : '';
    const question = this.#questions.get(value);
    this.#questions.delete(value);
    // The panel forgets its questions when it starts again: an unknown one is no attempt.
    if (!question || question.until <= this.#now()) {
      return { problem: 'late' };
    }
    const data = bytes(answer.data);
    const right = question.purpose === purpose && question.session === session
      && said.type === purpose && said.origin === this.#origin && said.crossOrigin !== true
      && data.length >= 37 && data.subarray(0, 32).equals(sha256(new URL(this.#origin).hostname))
      // Bit 0: the person was there. Bit 2: the device checked who the person is.
      && flag(data, 0) && flag(data, 2);
    return right ? { problem: null, data, client } : { problem: 'refused' };
  }

  static #signed(digest: string | null, data: Buffer, key: KeyObject, signature: Buffer): boolean {
    try {
      return verify(digest, data, key, signature);
    } catch {
      return false;
    }
  }
}

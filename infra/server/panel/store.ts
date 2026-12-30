import {
  existsSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { Account, Invite, Store } from './access.ts';
import type { Device } from './devices.ts';

/** The files of the panel, which only its own user reads. The password is in none of them. */
export default class FileStore implements Store {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
  }

  account = (): Account | null => this.#read('account.json');

  save = (account: Account): void => this.#write('account.json', account);

  invite = (): Invite | null => this.#read('invite.json');

  forgetInvite = (): void => rmSync(path.join(this.#directory, 'invite.json'), { force: true });

  step = (): number => this.#read<number>('step.json') ?? 0;

  saveStep = (step: number): void => this.#write('step.json', step);

  devices = (): readonly Device[] => this.#read('devices.json') ?? [];

  saveDevices = (devices: readonly Device[]): void => this.#write('devices.json', devices);

  #read<T>(name: string): T | null {
    const file = path.join(this.#directory, name);
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as T : null;
  }

  // A file is replaced and not written again, so a cut in the middle leaves the former one.
  #write(name: string, value: unknown): void {
    const file = path.join(this.#directory, name);
    writeFileSync(`${file}.new`, JSON.stringify(value), { mode: 0o600 });
    renameSync(`${file}.new`, file);
  }
}

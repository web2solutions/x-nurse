import {
  mkdir, readdir, rename, stat, writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { domain, mailRoot } from './webmail.ts';
import type Webmail from './webmail.ts';

/** 048/FR-015 and FR-016: the accounts of the domain, and the mail program of the server. */
export type Run = (command: string[]) => Promise<{ code: number; text: string }>;
export type Waiting = {
  id: string; queue: string; from: string; to: string[]; bytes: number; at: number; reason: string;
};
export type Account = { address: string; messages: number; bytes: number; kept: boolean };
export type MailServer = {
  running: boolean; accounts: Account[]; queue: Waiting[]; blocked: string[];
};
type Told = { ok: boolean; message: string };

/** RFC 2142 asks for these two. */
const kept = ['postmaster', 'abuse'];
const accountName = /^[a-z\d](?:[a-z\d._-]{0,62}[a-z\d])?$/u;
const queueId = /^[A-Za-z\d]{6,32}$/u;
// A change of the queue or of the program runs in its own unit, outside the limits of the agent.
const outside = ['/usr/bin/systemd-run', '--quiet', '--wait', '--collect', '--pipe'];

export function queueOf(text: string): Waiting[] {
  return text.split('\n').flatMap((line) => {
    try {
      const each = JSON.parse(line) as {
        queue_id: string; queue_name: string; sender: string; message_size: number;
        arrival_time: number; recipients: { address: string; delay_reason?: string }[];
      };
      return [{
        id: each.queue_id,
        queue: each.queue_name,
        from: each.sender,
        to: each.recipients.map(({ address }) => address),
        bytes: each.message_size,
        at: each.arrival_time * 1000,
        reason: each.recipients.find((one) => one.delay_reason)?.delay_reason ?? '',
      }];
    } catch {
      return [];
    }
  }).slice(0, 200);
}

export default class MailAdmin {
  readonly #root: string;

  readonly #run: Run;

  readonly #mail: Webmail;

  constructor(mail: Webmail, run: Run, root = mailRoot) {
    this.#mail = mail;
    this.#run = run;
    this.#root = root;
  }

  async #names(): Promise<string[]> {
    const found = await readdir(this.#root).catch(() => [] as string[]);
    return found.filter((name) => accountName.test(name)).sort();
  }

  async #account(name: string): Promise<Account> {
    const all = await readdir(
      path.join(this.#root, name),
      { recursive: true, withFileTypes: true },
    );
    const files = all.filter((each) => each.isFile());
    const sizes = await Promise.all(files.map(async (each) => (
      (await stat(path.join(each.parentPath, each.name)).catch(() => null))?.size ?? 0)));
    return {
      address: `${name}@${domain}`,
      messages: files.length,
      bytes: sizes.reduce((sum, size) => sum + size, 0),
      kept: kept.includes(name),
    };
  }

  async read(): Promise<MailServer> {
    const [active, waiting, names, blocked] = await Promise.all([
      this.#run(['/usr/bin/systemctl', 'is-active', '--quiet', 'postfix@-']),
      this.#run(['/usr/sbin/postqueue', '-j']),
      this.#names(),
      this.#mail.blocked(),
    ]);
    return {
      running: active.code === 0,
      accounts: await Promise.all(names.map((name) => this.#account(name))),
      queue: queueOf(waiting.text),
      blocked: [...blocked].sort(),
    };
  }

  /** The list that Postfix receives for is written from the directories, which are the accounts. */
  async #publish(): Promise<boolean> {
    const lines = (await this.#names()).map((name) => `${name}@${domain} ${domain}/${name}/`);
    const file = path.join(this.#root, '..', 'virtual');
    await writeFile(`${file}.new`, `${lines.join('\n')}\n`, { mode: 0o644 });
    await rename(`${file}.new`, file);
    return (await this.#run([...outside, '/usr/bin/systemctl', 'reload', 'postfix@-'])).code === 0;
  }

  async #add(name: string): Promise<Told> {
    if ((await this.#names()).includes(name)) return { ok: false, message: 'Esta conta já existe.' };
    const owner = await stat(this.#root);
    // The program that delivers is not this one, so the new directories are given to it.
    // eslint-disable-next-line no-restricted-syntax
    for (const folder of ['', 'new', 'cur', 'tmp']) {
      const place = path.join(this.#root, name, folder);
      // eslint-disable-next-line no-await-in-loop
      await mkdir(place, { recursive: true, mode: 0o700 });
      // eslint-disable-next-line no-await-in-loop
      await this.#run(['/usr/bin/chown', `${owner.uid}:${owner.gid}`, place]);
    }
    return await this.#publish()
      ? { ok: true, message: `${name}@${domain} já recebe.` }
      : { ok: false, message: 'A conta foi criada, mas o programa de e-mail não releu a lista.' };
  }

  async #remove(name: string): Promise<Told> {
    if (kept.includes(name)) return { ok: false, message: 'Esta conta é obrigatória no domínio.' };
    if (!(await this.#names()).includes(name)) return { ok: false, message: 'Esta conta não existe.' };
    const aside = path.join(this.#root, '.removed');
    await mkdir(aside, { recursive: true, mode: 0o700 });
    await rename(path.join(this.#root, name), path.join(aside, `${name}-${Date.now()}`));
    return await this.#publish()
      ? { ok: true, message: `${name}@${domain} não recebe mais. O e-mail ficou guardado no servidor.` }
      : { ok: false, message: 'A conta saiu, mas o programa de e-mail não releu a lista.' };
  }

  async act(asked: unknown): Promise<Told> {
    const {
      what, name, id, address,
    } = Object(asked) as Readonly<Record<'what' | 'name' | 'id' | 'address', unknown>>;
    if ((what === 'add' || what === 'remove')) {
      if (typeof name !== 'string' || !accountName.test(name)) {
        return { ok: false, message: 'Use letras minúsculas, números, ponto, hífen ou sublinhado.' };
      }
      return what === 'add' ? this.#add(name) : this.#remove(name);
    }
    if (what === 'unblock' && typeof address === 'string') {
      await this.#mail.unblock(address);
      return { ok: true, message: '' };
    }
    if (what === 'flush') {
      const { code } = await this.#run(['/usr/sbin/postqueue', '-f']);
      return code === 0
        ? { ok: true, message: 'A fila está sendo enviada de novo.' }
        : { ok: false, message: 'O programa de e-mail não respondeu.' };
    }
    // `postsuper -d ALL` removes everything, so only the name of one message passes.
    if (what === 'delete' && typeof id === 'string' && queueId.test(id) && id !== 'ALL') {
      const { code } = await this.#run([...outside, '/usr/sbin/postsuper', '-d', id]);
      return code === 0
        ? { ok: true, message: 'A fila está sendo enviada de novo.' }
        : { ok: false, message: 'O programa de e-mail não respondeu.' };
    }
    return { ok: false, message: 'O pedido não é válido.' };
  }
}

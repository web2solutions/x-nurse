import {
  chmod, mkdir, readdir, readFile, rename, rm, writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const asIs = /\.(?:json|xml|txt)$/u;

/**
 * The generated pages on disk, where nginx finds them (039/FR-001, decision 0066). A visitor always
 * gets a whole file: each one is written beside its place and then moved into it.
 */
export default class PageStore {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  /** The file of an address, or null when no file may have that name. */
  static fileOf(address: string): string | null {
    let decoded: string;
    try {
      decoded = decodeURIComponent(address);
    } catch {
      return null;
    }
    if (decoded === '/') return 'index.html';
    const parts = decoded.slice(1).split('/');
    const safe = decoded.startsWith('/') && parts.every((part) => (
      part !== '' && !part.startsWith('.') && Buffer.byteLength(part) <= 200
      && ![...part].some((char) => char.charCodeAt(0) < 32 || char === '\\')
    ));
    if (!safe) return null;
    const file = parts.join('/');
    if (file.startsWith('molecula/')) return `${file}.txt`;
    return asIs.test(file) ? file : `${file}.html`;
  }

  /** The address of a file, the reverse of `fileOf`. */
  static addressOf(file: string): string {
    if (file === 'index.html') return '/';
    const name = file.startsWith('molecula/') || file.endsWith('.html')
      ? file.replace(/\.(?:html|txt)$/u, '') : file;
    return `/${name.split('/').map(encodeURIComponent).join('/')}`;
  }

  /** Writes one page and its compressed copy. The same content keeps the file, and its date. */
  async write(address: string, content: Buffer): Promise<void> {
    const file = PageStore.fileOf(address);
    if (file === null) throw new Error('the address cannot be a file');
    const target = path.join(this.#root, file);
    const former = await readFile(target).catch(() => null);
    // A process that ended between the two files left them apart, so both are compared.
    if (former?.equals(content) && await PageStore.#unpacks(`${target}.gz`, content)) return;
    await this.#folder(path.dirname(target));
    // Both are ready before either moves: only two renames stand between the old page and the new.
    const packed = await PageStore.#beside(`${target}.gz`, gzipSync(content, { level: 6 }));
    const plain = await PageStore.#beside(target, content);
    await rename(packed, `${target}.gz`);
    await rename(plain, target);
  }

  async remove(address: string): Promise<void> {
    const file = PageStore.fileOf(address);
    if (file === null) return;
    const target = path.join(this.#root, file);
    await Promise.all([target, `${target}.gz`].map((one) => rm(one, { force: true })));
  }

  /** The address of every page that has a file. */
  async addresses(): Promise<string[]> {
    const entries = await readdir(this.#root, { recursive: true, withFileTypes: true })
      .catch(() => []);
    return entries
      .filter((entry) => entry.isFile() && /^[^.].*\.(?:html|txt|json|xml)$/u.test(entry.name))
      .map((entry) => path.relative(this.#root, path.join(entry.parentPath, entry.name)))
      .map((file) => PageStore.addressOf(file));
  }

  /** What the generator remembers. The name begins with a dot, and nginx serves none of those. */
  async read<T>(name: 'state' | 'list'): Promise<T | null> {
    try {
      return JSON.parse(await readFile(path.join(this.#root, `.${name}.json`), 'utf8')) as T;
    } catch {
      return null;
    }
  }

  async save(name: 'state' | 'list', value: unknown): Promise<void> {
    await this.#folder(this.#root);
    await PageStore.#put(path.join(this.#root, `.${name}.json`), Buffer.from(JSON.stringify(value)));
  }

  /** nginx is another user, so every folder and file is readable by all: the pages are public. */
  async #folder(folder: string): Promise<void> {
    await mkdir(folder, { recursive: true });
    const inner = path.relative(this.#root, folder);
    const steps = inner === '' ? [] : inner.split(path.sep);
    await Promise.all(steps.map((_step, index) => (
      chmod(path.join(this.#root, ...steps.slice(0, index + 1)), 0o755)
    )));
  }

  static async #unpacks(file: string, content: Buffer): Promise<boolean> {
    return readFile(file).then((packed) => gunzipSync(packed).equals(content)).catch(() => false);
  }

  static async #put(target: string, content: Buffer): Promise<void> {
    await rename(await PageStore.#beside(target, content), target);
  }

  /** Writes the content beside its place, and gives the name it has there. */
  static async #beside(target: string, content: Buffer): Promise<string> {
    // One process writes, and one page at a time for each address, so the name is free.
    const beside = path.join(path.dirname(target), `.${path.basename(target)}.new`);
    await writeFile(beside, content);
    await chmod(beside, 0o644);
    return beside;
  }
}

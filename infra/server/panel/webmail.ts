import { randomUUID } from 'node:crypto';
import {
  chown, mkdir, open, readdir, rename, stat, unlink, writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import {
  deliver, encodedWord, mailDate, textBody,
} from './mail.ts';
import { folders, type Folder } from './mail-folders.ts';
import { ipOfReceived, type Seen } from './mail-stats.ts';

/** 048: the mail that the server received, read from its Maildir, and the reply to one message. */
export const domain = 'x-coach.app';
export const mailRoot = `/var/mail/xnurse/${domain}`;

export type { Folder };
const directories: Readonly<Record<Folder, string>> = {
  inbox: '', sent: '.Sent', archive: '.Archive', spam: '.Junk', trash: '.Trash',
};
export const changes = ['inbox', 'archive', 'spam', 'trash', 'delete', 'read', 'unread', 'pin', 'unpin'] as const;
export type Change = (typeof changes)[number];

export type MailRow = {
  /** Where the message is now. It changes when the message moves or gets a mark. */
  id: string;
  /** What stays the same wherever the message goes. */
  key: string;
  box: string; folder: Folder; from: string; to: string; subject: string; at: number; start: string;
  seen: boolean; pinned: boolean; files: number;
};
export type MailAccount = { address: string; unread: number };
export type MailList = {
  configured: boolean; accounts: MailAccount[]; messages: MailRow[]; total: number;
};
export type MailMessage = Omit<MailRow, 'files'> & {
  text: string; html: string | null; cc: string; replyTo: string | null; cut: boolean;
  /** The address alone, and whether the filter of the server marked it. */
  sender: string | null; marked: boolean;
  files: { name: string; type: string; bytes: number }[];
};
export type Attached = { name: string; type: string; data: string };
export type Draft = {
  from: string; to: string; cc?: string; subject: string; text: string;
  html?: string; files?: readonly Attached[];
};
type Told = { ok: boolean; message: string };

const listed = 200;
const readBytes = 12_000_000;
/** The most HTML that is written again for one message. */
const htmlBytes = 500_000;
export const longestFiles = 5_000_000;
const mostFiles = 10;
const blockedName = '.blocked';
const mostBlocked = 2000;
const headBytes = 65_536;
const deepest = 5;
const mostParts = 50;
export const longestReply = 10_000;

const boxName = /^[a-z\d][a-z\d._-]{0,63}$/u;
const fileName = /^[\w][\w.,=:+-]*$/u;
type Place = { box: string; folder: Folder; state: 'new' | 'cur'; file: string };

/** `<account>/[<folder>/]<new or cur>/<file>`, and nothing that leaves the mailbox. */
export function placeOf(value: unknown): Place | null {
  if (typeof value !== 'string' || value.length > 300) return null;
  const parts = value.split('/');
  const [box, file] = [parts[0] ?? '', parts.at(-1) ?? ''];
  const state = parts.at(-2);
  const directory = parts.length === 4 ? parts[1]! : '';
  const folder = folders.find((name) => directories[name] === directory);
  return (parts.length === 3 || (parts.length === 4 && directory !== '')) && folder
    && boxName.test(box) && (state === 'new' || state === 'cur') && fileName.test(file)
    ? {
      box, folder, state, file,
    } : null;
}
export const isMailId = (value: unknown): value is string => placeOf(value) !== null;

const idOf = ({
  box, folder, state, file,
}: Place): string => [box, directories[folder], state, file].filter(Boolean).join('/');
/** The marks of a Maildir: `F` is pinned and `S` is seen. */
const marksOf = (file: string): string => file.split(':2,')[1] ?? '';
const uniqueOf = (file: string): string => file.split(':')[0]!;

type Headers = Map<string, string>;
type Part = { headers: Headers; body: string };

/** The bytes are kept one in one character, so that each part is decoded with its own set. */
function split(raw: string): Part {
  const end = /\r?\n\r?\n/u.exec(raw);
  const head = end ? raw.slice(0, end.index) : raw;
  const headers: Headers = new Map();
  head.replace(/\r?\n[ \t]+/gu, ' ').split(/\r?\n/u).forEach((line) => {
    const at = line.indexOf(':');
    const name = line.slice(0, at).trim().toLowerCase();
    if (at > 0 && !headers.has(name)) headers.set(name, line.slice(at + 1).trim());
  });
  return { headers, body: end ? raw.slice(end.index + end[0].length) : '' };
}

function decoded(bytes: string, charset: string): string {
  const buffer = Buffer.from(bytes, 'latin1');
  try {
    return new TextDecoder(charset || 'utf-8').decode(buffer);
  } catch {
    return new TextDecoder().decode(buffer);
  }
}

const quoted = (text: string): string => text
  .replace(/=\r?\n/gu, '')
  .replace(/=([\dA-F]{2})/giu, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

/** A header in words: its encoded parts, and no line break or other control. */
export function words(header: string): string {
  return decoded(header, 'utf-8')
    .replace(/\?=\s+=\?/gu, '?==?')
    .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/giu, (
      _,
      charset: string,
      kind: string,
      text: string,
    ) => (
      decoded(kind.toLowerCase() === 'b'
        ? Buffer.from(text, 'base64').toString('latin1')
        : quoted(text.replaceAll('_', ' ')), charset)))
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/gu, ' ')
    .trim()
    .slice(0, 500);
}

const parameter = (header: string, name: string): string => {
  const found = new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'iu').exec(header);
  return found?.[1] ?? found?.[2] ?? '';
};

const transferred = ({ headers, body }: Part): string => {
  const how = (headers.get('content-transfer-encoding') ?? '').toLowerCase();
  if (how === 'base64') return Buffer.from(body, 'base64').toString('latin1');
  return how === 'quoted-printable' ? quoted(body) : body;
};

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};
const unescaped = (text: string): string => text
  .replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]+);/giu, (whole, name: string) => {
    if (name[0] !== '#') return entities[name.toLowerCase()] ?? whole;
    const code = Number(name[1] === 'x' || name[1] === 'X' ? `0x${name.slice(2)}` : name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
export const escaped = (text: string): string => text
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Elements whose content is never shown. */
const unshown = new Set([
  'script', 'style', 'head', 'title', 'template', 'svg', 'math', 'iframe', 'object', 'noscript',
]);

type Token = { text: string } | { name: string; closing: boolean; rest: string };

/**
 * The text and the marks of HTML, read once from the start to the end. A sender chooses these
 * bytes, so no step looks again at what it has passed, whatever they are.
 */
function tokens(html: string): Token[] {
  const found: Token[] = [];
  const opening = /^<(\/?)([a-z][a-z\d]*)\b/iu;
  let at = 0;
  let close = -1;
  const text = (to: number) => { if (to > at) found.push({ text: html.slice(at, to) }); at = to; };
  let from = 0;
  while (at < html.length) {
    const mark = html.indexOf('<', from);
    if (mark === -1) break;
    from = mark + 1;
    if (html.startsWith('<!--', mark)) {
      const end = html.indexOf('-->', mark + 4);
      text(mark);
      // A comment that never ends hides the rest, as a browser does.
      at = end === -1 ? html.length : end + 3;
      from = at;
    } else {
      if (close !== html.length && close <= mark) {
        const next = html.indexOf('>', mark + 1);
        close = next === -1 ? html.length : next;
      }
      const nested = html.indexOf('<', mark + 1);
      const whole = close < html.length && (nested === -1 || nested > close);
      const tag = whole ? opening.exec(html.slice(mark, mark + 40)) : null;
      if (whole && (tag || html[mark + 1] === '!')) {
        text(mark);
        at = close + 1;
        from = at;
        if (tag) {
          const name = tag[2]!.toLowerCase();
          const closing = tag[1] === '/';
          if (!closing && unshown.has(name)) {
            const end = new RegExp(`</${name}\\s*>`, 'giu');
            end.lastIndex = at;
            at = end.exec(html) ? end.lastIndex : html.length;
            from = at;
            found.push({ text: ' ' });
          } else {
            found.push({ name, closing, rest: html.slice(mark + tag[0].length, close) });
          }
        }
      }
    }
  }
  text(html.length);
  return found;
}

const breaks = new Set(['br', 'p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote']);

/** The words of an HTML message, without its marks. */
export function textOfHtml(html: string): string {
  return unescaped(tokens(html).map((token) => {
    if ('text' in token) return token.text;
    return breaks.has(token.name) && (token.closing || token.name === 'br') ? '\n' : ' ';
  }).join(''))
    .replace(/[ \t]+/gu, ' ')
    .replace(/ ?\n ?/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

const allowed = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'hr', 'i', 'li', 'ol',
  'p', 'pre', 's', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
]);

/**
 * 048/FR-013: HTML that is written again, never passed on. Only the marks of the list are written,
 * with no attribute but the address of a link, and every other character is text.
 */
export function cleanHtml(html: string): string {
  return tokens(html).map((token) => {
    if ('text' in token) return escaped(unescaped(token.text));
    const { name, closing, rest } = token;
    if (!allowed.has(name)) return '';
    if (closing) return `</${name}>`;
    if (name !== 'a') return `<${name}>`;
    const link = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/iu.exec(rest);
    const to = unescaped(link?.[1] ?? link?.[2] ?? link?.[3] ?? '').trim();
    return /^(https?:\/\/|mailto:)/iu.test(to)
      ? `<a href="${escaped(to)}" target="_blank" rel="noopener noreferrer">` : '<a>';
  }).join('');
}

type Found = {
  plain: string[];
  html: string[];
  files: { name: string; type: string; data: string }[];
  parts: number;
};

function walk(part: Part, found: Found, depth: number): void {
  Object.assign(found, { parts: found.parts + 1 });
  if (depth > deepest || found.parts > mostParts) return;
  const type = part.headers.get('content-type') ?? 'text/plain';
  const kind = type.split(';')[0]!.trim().toLowerCase();
  const boundary = parameter(type, 'boundary');
  if (kind.startsWith('multipart/') && boundary !== '') {
    part.body.split(`--${boundary}`).slice(1, mostParts + 1).forEach((piece) => {
      if (!piece.startsWith('--')) walk(split(piece.replace(/^[ \t]*\r?\n/u, '')), found, depth + 1);
    });
    return;
  }
  const disposition = part.headers.get('content-disposition') ?? '';
  const name = words(parameter(disposition, 'filename') || parameter(type, 'name'));
  if (name !== '' || /^\s*attachment/iu.test(disposition) || !['text/plain', 'text/html'].includes(kind)) {
    found.files.push({ name: name || kind, type: kind, data: transferred(part) });
    return;
  }
  (kind === 'text/html' ? found.html : found.plain)
    .push(decoded(transferred(part), parameter(type, 'charset')));
}

export function addressOf(header: string): string | null {
  const address = (/<([^<>]*)>\s*$/u.exec(header)?.[1] ?? header).trim();
  return /^[\w.!#$%&'*+/=?^`{|}~-]{1,64}@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+$/iu
    .test(address) ? address : null;
}

export function messageOf(
  raw: string,
  id: string,
  received: number,
  cut = false,
  marks = true,
): MailMessage {
  const place = placeOf(id)!;
  const part = split(raw);
  const found: Found = {
    plain: [], html: [], files: [], parts: 0,
  };
  walk(part, found, 0);
  const marked = found.html.join('\n');
  const long = marked.length > htmlBytes;
  const html = marked.slice(0, htmlBytes);
  const text = (found.plain.join('\n').trim() || textOfHtml(html))
    .replaceAll('\r\n', '\n');
  const header = (name: string) => words(part.headers.get(name) ?? '');
  const written = Date.parse(header('date'));
  return {
    id,
    key: `${place.box}/${uniqueOf(place.file)}`,
    box: `${place.box}@${domain}`,
    folder: place.folder,
    seen: place.folder === 'sent' || marksOf(place.file).includes('S'),
    pinned: marksOf(place.file).includes('F'),
    from: header('from'),
    to: header('to'),
    cc: header('cc'),
    sender: addressOf(header('from')),
    marked: /^\s*yes/iu.test(header('x-spam-flag') || header('x-spam')),
    // A row of the list shows no HTML.
    html: marks && found.html.length > 0 ? cleanHtml(html) : null,
    subject: header('subject'),
    // The date of the sender can lie. One in the future gives way to the arrival.
    at: Number.isNaN(written) || written > received ? received : written,
    start: text.replace(/\s+/gu, ' ').slice(0, 160),
    text,
    replyTo: addressOf(header('reply-to') || header('from')),
    cut: cut || long,
    files: found.files.map(({ name, type, data }) => ({ name, type, bytes: data.length })),
  };
}

async function read(
  root: string,
  id: string,
  most: number,
  marks = true,
): Promise<MailMessage> {
  const file = await open(path.join(root, id), 'r');
  try {
    const { size, mtimeMs } = await file.stat();
    const buffer = Buffer.alloc(Math.min(size, most));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const raw = buffer.toString('latin1', 0, bytesRead);
    return messageOf(raw, id, Math.round(mtimeMs), size > most, marks);
  } finally {
    await file.close();
  }
}

/** The files that a person attached. Null when they are not files, or too large. */
function filesOf(value: unknown): Attached[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > mostFiles) return null;
  const files = value.map((each) => {
    const { name, type, data } = Object(each) as Record<keyof Attached, unknown>;
    return typeof name === 'string' && typeof data === 'string' && /^[A-Za-z\d+/]*={0,2}$/u.test(data)
      ? {
        // eslint-disable-next-line no-control-regex
        name: name.replace(/[\u0000-\u001f\u007f"\\/]/gu, '_').slice(0, 100) || 'anexo',
        type: typeof type === 'string' && /^[\w.+-]{1,100}\/[\w.+-]{1,100}$/u.test(type) ? type : 'application/octet-stream',
        data,
      } : null;
  });
  const bytes = files.reduce((sum, file) => sum + (file?.data.length ?? 0) * 0.75, 0);
  return files.every((file) => file !== null) && bytes <= longestFiles
    ? files as Attached[] : null;
}

const nameWord = (name: string): string => (/^[ -~]*$/u.test(name) ? name : encodedWord(name));

/** The body of a message: the text, its marked form beside it, and the files after them. */
function bodyOf(text: string, html: string, files: readonly Attached[]): string[] {
  const plain = textBody(text.replace(/\r?\n/gu, '\r\n'));
  const [one, two] = [`a-${randomUUID()}`, `m-${randomUUID()}`];
  const content = html === '' ? plain : [
    `Content-Type: multipart/alternative; boundary="${one}"`,
    '',
    `--${one}`,
    ...plain.slice(1),
    `--${one}`,
    'Content-Type: text/html; charset=utf-8',
    ...textBody(html).slice(2),
    `--${one}--`,
  ];
  const version = 'MIME-Version: 1.0';
  if (files.length === 0) return html === '' ? content : [version, ...content];
  return [
    version,
    `Content-Type: multipart/mixed; boundary="${two}"`,
    '',
    `--${two}`,
    ...content.filter((line) => line !== version),
    ...files.flatMap(({ name, type, data }) => [
      `--${two}`,
      `Content-Type: ${type}; name="${nameWord(name)}"`,
      `Content-Disposition: attachment; filename="${nameWord(name)}"`,
      'Content-Transfer-Encoding: base64',
      '',
      ...(data.match(/.{1,76}/gu) ?? []),
    ]),
    `--${two}--`,
  ];
}

/** The date, size, sender, and connection of a message, from its first lines. */
async function headOf(root: string, id: string): Promise<Omit<Seen, 'box' | 'folder'>> {
  const file = await open(path.join(root, id), 'r');
  try {
    const { size, mtimeMs } = await file.stat();
    const buffer = Buffer.alloc(Math.min(size, headBytes));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const { headers } = split(buffer.toString('latin1', 0, bytesRead));
    const written = Date.parse(words(headers.get('date') ?? ''));
    return {
      at: Number.isNaN(written) || written > mtimeMs ? Math.round(mtimeMs) : written,
      bytes: size,
      sender: addressOf(words(headers.get('from') ?? '')),
      ip: ipOfReceived(headers.get('received') ?? ''),
    };
  } finally {
    await file.close();
  }
}

/** The addresses of a field that a person wrote. Null when one of them is not an address. */
export function addressList(field: unknown): string[] | null {
  if (typeof field !== 'string' || field.length > 2000) return null;
  const found = field.split(/[,;]/u).map((each) => each.trim()).filter(Boolean).map(addressOf);
  return found.length <= 10 && found.every((each) => each !== null) ? found as string[] : null;
}

export default class Webmail {
  readonly #root: string;

  readonly #port: number;

  constructor(root = mailRoot, port = 25) {
    this.#root = root;
    this.#port = port;
  }

  /** The accounts, which are the directories of the mailbox. Null without a mailbox. */
  async #boxes(): Promise<string[] | null> {
    const found = await readdir(this.#root).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    return found?.filter((box) => boxName.test(box)).sort() ?? null;
  }

  async list(): Promise<MailList> {
    const boxes = await this.#boxes();
    if (boxes === null) {
      return {
        configured: false, accounts: [], messages: [], total: 0,
      };
    }
    const places = await this.#places(boxes);
    const blocked = await this.blocked();
    await Promise.all(places.filter((place) => place.folder === 'inbox' && place.state === 'new')
      .map(async (place) => {
        const found = await read(this.#root, idOf(place), headBytes, false).catch(() => null);
        if (found && (found.marked || blocked.has(found.sender?.toLowerCase() ?? ''))) {
          const to = await this.#changeOne(place, 'spam').catch(() => null);
          if (to) Object.assign(place, to);
        }
      }));
    const accounts = boxes.map((box) => ({
      address: `${box}@${domain}`,
      unread: places.filter((place) => place.box === box && place.folder === 'inbox'
        && !marksOf(place.file).includes('S')).length,
    }));
    const dated = await this.#newest(places);
    // The newest of each folder, so that a flood of spam hides no other mail.
    const kept = folders.flatMap((folder) => dated
      .filter((each) => each.place.folder === folder).slice(0, listed));
    const messages: MailRow[] = [];
    // One at a time: a full mailbox costs time, and not memory.
    // eslint-disable-next-line no-restricted-syntax
    for (const { place } of kept) {
      // eslint-disable-next-line no-await-in-loop
      const found = await read(this.#root, idOf(place), headBytes, false).catch(() => null);
      if (found) {
        const {
          text, html, cc, replyTo, cut, files, sender, marked, ...row
        } = found;
        messages.push({ ...row, files: files.length });
      }
    }
    return {
      configured: true,
      accounts,
      messages: messages.sort((a, b) => b.at - a.at),
      total: places.length,
    };
  }

  /** What the numbers need of each message, from its first lines. */
  async seen(most = 5000): Promise<{ boxes: string[]; seen: (Seen & { read: boolean })[] }> {
    const boxes = await this.#boxes() ?? [];
    const all = await this.#places(boxes);
    const places = all.length > most
      ? (await this.#newest(all)).map(({ place }) => place) : all;
    const seen: (Seen & { read: boolean })[] = [];
    // eslint-disable-next-line no-restricted-syntax
    for (const place of places.slice(0, most)) {
      // eslint-disable-next-line no-await-in-loop
      const found = await headOf(this.#root, idOf(place)).catch(() => null);
      if (found) {
        seen.push({
          box: `${place.box}@${domain}`, folder: place.folder, read: marksOf(place.file).includes('S'), ...found,
        });
      }
    }
    return { boxes: boxes.map((box) => `${box}@${domain}`), seen };
  }

  async #newest(places: readonly Place[]): Promise<{ place: Place; at: number }[]> {
    const dated = await Promise.all(places.map(async (place) => {
      const found = await stat(path.join(this.#root, idOf(place))).catch(() => null);
      return { place, at: found?.mtimeMs ?? 0 };
    }));
    return dated.sort((a, b) => b.at - a.at);
  }

  async #places(boxes: readonly string[]): Promise<Place[]> {
    return (await Promise.all(boxes.flatMap((box) => folders.flatMap((folder) => (
      (['new', 'cur'] as const).map(async (state) => (
        (await readdir(path.join(this.#root, box, directories[folder], state)).catch(() => []))
          .map((file): Place => ({
            box, folder, state, file,
          }))))))))).flat().filter((place) => isMailId(idOf(place)));
  }

  async open(id: string): Promise<MailMessage | null> {
    return isMailId(id) ? read(this.#root, id, readBytes).catch(() => null) : null;
  }

  /** Moves or marks messages. Only what is in the trash is removed for good. */
  async change(ids: unknown, what: unknown): Promise<Told> {
    const kind = changes.find((each) => each === what);
    if (!kind || !Array.isArray(ids) || ids.length === 0 || ids.length > listed) {
      return { ok: false, message: 'O pedido não é válido.' };
    }
    let done = 0;
    // eslint-disable-next-line no-restricted-syntax
    for (const id of ids) {
      const place = placeOf(id);
      if (place && (kind !== 'delete' || place.folder === 'trash')) {
        const learns = kind === 'spam' || (kind === 'inbox' && place.folder === 'spam');
        // eslint-disable-next-line no-await-in-loop
        const sender = learns ? (await this.open(id as string))?.sender ?? null : null;
        // eslint-disable-next-line no-await-in-loop
        const moved = await this.#changeOne(place, kind).then(() => 1, () => 0);
        // eslint-disable-next-line no-await-in-loop
        if (moved && sender) await this.#block(sender, kind === 'spam');
        done += moved;
      }
    }
    return done === ids.length
      ? { ok: true, message: '' }
      : { ok: false, message: `Feito em ${done} de ${ids.length}. Atualize a lista.` };
  }

  async unblock(address: string): Promise<void> {
    await this.#block(address, false);
  }

  async blocked(): Promise<Set<string>> {
    const file = await open(path.join(this.#root, blockedName), 'r').catch(() => null);
    if (!file) return new Set();
    const text = await file.readFile('utf8').finally(() => file.close());
    return new Set(text.split('\n').filter(Boolean));
  }

  async #block(sender: string, block: boolean): Promise<void> {
    const blocked = await this.blocked();
    const address = sender.toLowerCase();
    // An own address is never blocked: a forged one would hide the own mail.
    if (block && !address.endsWith(`@${domain}`)) blocked.add(address);
    else blocked.delete(address);
    await writeFile(path.join(this.#root, blockedName), [...blocked].slice(-mostBlocked).join('\n'), { mode: 0o600 });
  }

  async #changeOne(place: Place, kind: Change): Promise<Place | null> {
    const from = path.join(this.#root, idOf(place));
    if (kind === 'delete') {
      await unlink(from);
      return null;
    }
    const marks = new Set(marksOf(place.file));
    if (kind === 'read') marks.add('S');
    if (kind === 'unread') marks.delete('S');
    if (kind === 'pin') marks.add('F');
    if (kind === 'unpin') marks.delete('F');
    const folder = folders.find((name) => name === kind) ?? place.folder;
    const to: Place = {
      box: place.box, folder, state: 'cur', file: `${uniqueOf(place.file)}:2,${[...marks].sort().join('')}`,
    };
    await this.#folder(place.box, folder);
    await rename(from, path.join(this.#root, idOf(to)));
    return to;
  }

  /** One attachment of a message, to be saved by the owner. */
  async file(id: string, at: number): Promise<Attached | null> {
    if (!isMailId(id)) return null;
    const file = await open(path.join(this.#root, id), 'r').catch(() => null);
    if (!file) return null;
    const buffer = Buffer.alloc(readBytes);
    const { bytesRead } = await file.read(buffer, 0, readBytes, 0).finally(() => file.close());
    const found: Found = {
      plain: [], html: [], files: [], parts: 0,
    };
    walk(split(buffer.toString('latin1', 0, bytesRead)), found, 0);
    const one = found.files[at];
    return one ? {
      name: one.name, type: one.type, data: Buffer.from(one.data, 'latin1').toString('base64'),
    } : null;
  }

  /** Makes a folder with the owner of the mailbox, so that delivery goes on. */
  async #folder(box: string, folder: Folder): Promise<void> {
    const owner = await stat(path.join(this.#root, box));
    const base = path.join(this.#root, box, directories[folder]);
    // eslint-disable-next-line no-restricted-syntax
    for (const state of ['', 'new', 'cur', 'tmp']) {
      // eslint-disable-next-line no-await-in-loop
      await mkdir(path.join(base, state), { recursive: true, mode: 0o700 });
      // eslint-disable-next-line no-await-in-loop
      await chown(path.join(base, state), owner.uid, owner.gid);
    }
  }

  /** Sends one message from an account, and keeps a copy of it. */
  async send(draft: unknown, former: string | null = null): Promise<Told> {
    const {
      from, to, cc = '', subject, text, html = '', files,
    } = Object(draft) as Record<keyof Draft, unknown>;
    const boxes = await this.#boxes() ?? [];
    const box = boxes.find((name) => `${name}@${domain}` === from);
    if (!box) return { ok: false, message: 'Escolha uma conta que existe.' };
    const [receivers, copies] = [addressList(to), addressList(cc)];
    if (!receivers?.length || !copies) {
      return { ok: false, message: 'Escreva até 10 endereços válidos, separados por vírgula.' };
    }
    if (typeof text !== 'string' || text.trim() === '' || text.length > longestReply) {
      return { ok: false, message: `Escreva a mensagem, com até ${longestReply} caracteres.` };
    }
    const attached = filesOf(files);
    if (!attached) return { ok: false, message: 'Os anexos passam de 5 MB ou de 10 arquivos.' };
    const marked = typeof html === 'string' && html.length <= longestReply * 10 ? cleanHtml(html) : '';
    // What a person typed cannot begin a header of its own.
    // eslint-disable-next-line no-control-regex
    const title = String(subject ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/gu, ' ').trim().slice(0, 500);
    const sender = `${box}@${domain}`;
    const lines = [
      `From: X-Coach <${sender}>`,
      `To: ${receivers.join(', ')}`,
      ...(copies.length ? [`Cc: ${copies.join(', ')}`] : []),
      `Subject: ${encodedWord(title)}`,
      `Date: ${mailDate(new Date())}`,
      `Message-ID: <${randomUUID()}@${domain}>`,
      ...(former ? [`In-Reply-To: ${former}`, `References: ${former}`] : []),
      ...bodyOf(text, marked, attached),
    ];
    await deliver({ port: this.#port, from: sender, to: [...receivers, ...copies] }, lines);
    await this.#folder(box, 'sent');
    await writeFile(
      path.join(this.#root, box, directories.sent, 'cur', `${Date.now()}.${randomUUID()}:2,S`),
      `${lines.join('\r\n')}\r\n`,
      { mode: 0o600 },
    ).catch(() => { process.stderr.write('webmail: the copy of a sent message was not kept\n'); });
    return { ok: true, message: 'Mensagem entregue ao servidor de e-mail.' };
  }

  /** Answers one message from the account that received it. */
  async reply(
    id: unknown,
    text: unknown,
    all: unknown = false,
    extra: { html?: unknown; files?: unknown } = {},
  ): Promise<Told> {
    const message = isMailId(id) ? await this.open(id) : null;
    if (!message) return { ok: false, message: 'Esta mensagem não existe mais.' };
    if (message.replyTo === null) {
      return { ok: false, message: 'O remetente não pode ser respondido.' };
    }
    const file = await open(path.join(this.#root, message.id), 'r');
    const head = Buffer.alloc(headBytes);
    const { bytesRead } = await file.read(head, 0, headBytes, 0).finally(() => file.close());
    const { headers } = split(head.toString('latin1', 0, bytesRead));
    const former = /^<[^<>\s]{1,250}>$/u.exec((headers.get('message-id') ?? '').trim())?.[0] ?? null;
    const others = all === true
      ? `${message.to},${message.cc}`.split(/[,;]/u).map((each) => addressOf(each.trim()))
        .filter((each): each is string => (
          each !== null && each !== message.box && each !== message.replyTo))
      : [];
    return this.send({
      from: message.box,
      to: message.replyTo,
      cc: [...new Set(others)].slice(0, 9).join(', '),
      subject: /^re:/iu.test(message.subject) ? message.subject : `Re: ${message.subject}`,
      text,
      html: extra.html,
      files: extra.files,
    }, former);
  }
}

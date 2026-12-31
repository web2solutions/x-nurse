import { isIP } from 'node:net';
import { networkOf } from './guard-address.ts';
import type { Receiver } from './mail-receiver.ts';
import type { Folder } from './mail-folders.ts';

/** 048/FR-017 and FR-018: what the mail shows in numbers, and who is refused. */
export type Seen = {
  box: string; folder: Folder; at: number; bytes: number; sender: string | null; ip: string | null;
};
export type Day = {
  at: number; received: number; spam: number; sent: number; refused: number;
};
export type Suspect = {
  network: string; refused: number; spam: number; last: number; reason: string; closed: boolean;
};
export type MailStats = {
  days: Day[];
  accounts: { address: string; messages: number; bytes: number; spam: number }[];
  senders: { name: string; count: number }[];
  suspects: Suspect[];
};
const dayMs = 86_400_000;

/** 048/FR-019: the last 24 hours, for the rest of the panel; `stuck` waited over 30 minutes. */
export type MailSummary = {
  accounts: number; unread: number; received: number; spam: number; refused: number;
  waiting: number; stuck: number;
  receiver?: Receiver;
};
export const stuckAfterMs = 30 * 60_000;

export function summaryOf(
  seen: readonly (Seen & { read: boolean })[],
  refusals: readonly Refusal[],
  queue: readonly { at: number }[],
  accounts: number,
  now: number,
): MailSummary {
  const today = (at: number) => at > now - dayMs;
  const arrived = seen.filter(({ folder, at }) => folder !== 'sent' && today(at));
  return {
    accounts,
    unread: seen.filter(({ folder, read }) => folder === 'inbox' && !read).length,
    received: arrived.filter(({ folder }) => folder !== 'spam').length,
    spam: arrived.filter(({ folder }) => folder === 'spam').length,
    refused: refusals.filter(({ at }) => today(at)).length,
    waiting: queue.length,
    stuck: queue.filter(({ at }) => at < now - stuckAfterMs).length,
  };
}

export type Refusal = { at: number; ip: string; reason: string };

export const spanDays = 14;

/** The address of the connection, from the line that the mail program of this server wrote. */
export function ipOfReceived(header: string): string | null {
  const found = /\[(?:IPv6:)?([\da-f.:]+)\][^[\]]*\bby mail\.x-coach\.app\b/iu.exec(header)?.[1];
  return found && isIP(found) ? found : null;
}

/** The reasons in words. */
const reasons: readonly [RegExp, string][] = [
  [/Relay access denied/iu, 'Tentou usar o servidor para enviar a outros'],
  [/User unknown|Recipient address rejected/iu, 'Endereço que não existe'],
  [/Message size|too big|exceeds/iu, 'Mensagem grande demais'],
  [/AUTH|SASL/u, 'Tentou entrar com senha'],
];

/** Lines of `journalctl -o short-unix` with the connections that the mail program refused. */
export function refusalsOf(text: string): Refusal[] {
  return text.split('\n').flatMap((line) => {
    const at = Number(/^(\d+)\./u.exec(line)?.[1]) * 1000;
    const found = /(?:NOQUEUE: reject: \w+ from|lost connection after AUTH from|SASL \w+ authentication failed.*?)[^[]*\[([\da-f.:]+)\](.*)$/iu.exec(line);
    if (!at || !found || !isIP(found[1]!) || found[1]!.startsWith('127.') || found[1] === '::1') return [];
    return [{ at, ip: found[1]!, reason: reasons.find(([sign]) => sign.test(line))?.[1] ?? 'Recusado' }];
  });
}

/** The addresses of the sets of `nft list table`, in the form that the list of suspects uses. */
export const closedOf = (rules: string): string[] => (
  [...rules.matchAll(/elements = \{([^}]*)\}/gu)].flatMap(([, list]) => list!.split(',')
    .map((each) => each.trim().split(' ')[0]!).filter(Boolean)));

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

export function statsOf(
  seen: readonly Seen[],
  refusals: readonly Refusal[],
  closed: ReadonlySet<string>,
  boxes: readonly string[],
  now: number,
): MailStats {
  const days: Day[] = Array.from({ length: spanDays }, (_, index) => ({
    at: startOfDay(now - (spanDays - 1 - index) * dayMs), received: 0, spam: 0, sent: 0, refused: 0,
  }));
  const dayOf = (at: number) => days.find((day) => day.at === startOfDay(at));
  const senders = new Map<string, number>();
  const suspects = new Map<string, Suspect>();
  const suspect = (ip: string, at: number, reason: string, what: 'refused' | 'spam') => {
    const network = networkOf(ip);
    const found = suspects.get(network) ?? {
      network, refused: 0, spam: 0, last: 0, reason, closed: closed.has(network),
    };
    found[what] += 1;
    if (at >= found.last) Object.assign(found, { last: at, reason });
    suspects.set(network, found);
  };
  seen.forEach((each) => {
    const day = dayOf(each.at);
    let kind: 'sent' | 'spam' | 'received' = each.folder === 'spam' ? 'spam' : 'received';
    if (each.folder === 'sent') kind = 'sent';
    if (day) day[kind] += 1;
    if (kind === 'sent') return;
    const host = each.sender?.split('@')[1]?.toLowerCase();
    if (host) senders.set(host, (senders.get(host) ?? 0) + 1);
    if (kind === 'spam' && each.ip) suspect(each.ip, each.at, 'Enviou spam', 'spam');
  });
  refusals.forEach((each) => {
    const day = dayOf(each.at);
    if (day) day.refused += 1;
    suspect(each.ip, each.at, each.reason, 'refused');
  });
  return {
    days,
    accounts: boxes.map((box) => {
      const own = seen.filter((each) => each.box === box);
      return {
        address: box,
        messages: own.length,
        bytes: own.reduce((sum, each) => sum + each.bytes, 0),
        spam: own.filter((each) => each.folder === 'spam').length,
      };
    }),
    senders: [...senders].map(([name, count]) => ({ name, count }))
      .sort((one, other) => other.count - one.count).slice(0, 8),
    suspects: [...suspects.values()].sort((one, other) => other.last - one.last).slice(0, 100),
  };
}

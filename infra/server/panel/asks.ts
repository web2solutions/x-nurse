import { isIP } from 'node:net';
import { isNetwork } from './guard.ts';
import { logSources, type LogSource } from './log-sources.ts';
import type { LogAsk } from './logs.ts';
import { networkOf, type Cause, type OriginKind } from './origins.ts';
import type { RequestAsk } from './requests.ts';

/** What a page may ask of the server (040, plan 5). There is no other question. */
export type Ask =
  | { kind: 'history'; keys: string[]; from: number; to: number }
  | { kind: 'process'; pid: number; startedAt?: number }
  | { kind: 'plan'; id: string }
  | { kind: 'query'; id: string }
  | { kind: 'ticket-history'; from: number; to: number; before: string | null }
  | { kind: 'request'; id: number }
  | { kind: 'origin-events'; network: string; before: number | null }
  | { kind: 'origin-list'; mode: 'attacks' | 'closed'; before: string | null }
  | { kind: 'load-run'; at: number }
  | { kind: 'release-run'; at: number; commit: string | null }
  | { kind: 'nginx-files' }
  | { kind: 'origin'; network: string }
  | { kind: 'ci-run'; id: string }
  | { kind: 'trace'; code: string }
  | { kind: 'data' }
  | ({ kind: 'log' } & LogAsk)
  | ({ kind: 'requests'; to?: number; snapshot?: string | null;
    path?: string | null; country?: string | null } & RequestAsk);
export type Told = { ok: true; value: unknown } | { ok: false; message: string };

const causes: readonly (Cause | 'errors')[] = ['errors', 'fine', 'probe', 'gave-up', 'broken-link', 'not-found', 'limited', 'refused', 'entry', 'too-large', 'late', 'failed'];
const kinds: readonly OriginKind[] = ['person', 'robot', 'attack', 'own'];
const longestDays = 92;

const isTime = (value: unknown): value is number => (
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < 1e14);
const isText = (value: unknown, longest: number): value is string => (
  typeof value === 'string' && value.length <= longest);
const isOrigin = (value: unknown): value is string => (
  isNetwork(value) || (typeof value === 'string' && isIP(value) === 6));
const one = <T extends string>(list: readonly T[], value: unknown): value is T => (
  (list as readonly unknown[]).includes(value));

export const isSource = (value: unknown): value is LogSource => (
  typeof value === 'string' && Object.hasOwn(logSources, value));

/** Only a known form passes, with only its own fields, so that the agent never gets another. */
export function askOf(value: unknown): Ask | null {
  const asked = Object(value) as Record<string, unknown>;
  switch (asked.kind) {
    case 'history': {
      const { keys, from, to } = asked;
      return Array.isArray(keys) && keys.length > 0 && keys.length <= 12
        && keys.every((key) => typeof key === 'string' && /^[\w.@-]{1,80}$/u.test(key))
        && isTime(from) && isTime(to) && to > from && to - from <= longestDays * 86_400_000
        ? {
          kind: 'history', keys: keys as string[], from, to,
        } : null;
    }
    case 'process':
      return Number.isSafeInteger(asked.pid) && Number(asked.pid) > 0
        && (asked.startedAt === undefined || isTime(asked.startedAt))
        ? {
          kind: 'process',
          pid: Number(asked.pid),
          ...(asked.startedAt === undefined ? {} : { startedAt: asked.startedAt }),
        } : null;
    case 'plan': case 'query':
      return typeof asked.id === 'string' && /^-?\d{1,20}$/u.test(asked.id)
        ? { kind: asked.kind, id: asked.id } : null;
    case 'request':
      return isTime(asked.id) && asked.id > 0 ? { kind: 'request', id: asked.id } : null;
    case 'ticket-history':
      return isTime(asked.from) && isTime(asked.to) && asked.to > asked.from
        && asked.to - asked.from <= 180 * 86_400_000
        && (asked.before === null || isText(asked.before, 3000))
        ? {
          kind: 'ticket-history', from: asked.from, to: asked.to, before: asked.before,
        } : null;
    case 'origin-events':
      return isOrigin(asked.network) && (asked.before === null || isTime(asked.before))
        ? { kind: 'origin-events', network: asked.network, before: asked.before } : null;
    case 'origin-list':
      return (asked.mode === 'attacks' || asked.mode === 'closed')
        && (asked.before === null || isText(asked.before, 2000))
        ? { kind: 'origin-list', mode: asked.mode, before: asked.before } : null;
    case 'load-run':
      return isTime(asked.at) ? { kind: 'load-run', at: asked.at } : null;
    case 'release-run':
      return isTime(asked.at) && (asked.commit === null || (typeof asked.commit === 'string'
        && /^[a-f\d]{7,64}$/iu.test(asked.commit)))
        ? { kind: 'release-run', at: asked.at, commit: asked.commit } : null;
    case 'ci-run':
      return typeof asked.id === 'string' && /^\d{1,20}$/u.test(asked.id) ? { kind: 'ci-run', id: asked.id } : null;
    case 'trace':
      return typeof asked.code === 'string' && /^[\w-]{8,64}$/u.test(asked.code) ? { kind: 'trace', code: asked.code } : null;
    case 'origin':
      return isOrigin(asked.network) ? { kind: 'origin', network: asked.network } : null;
    case 'nginx-files': case 'data':
      return { kind: asked.kind };
    case 'log': {
      const {
        source, find, level, before, around,
      } = asked;
      return isSource(source) && isText(find, 200) && one(['all', 'warning', 'error'] as const, level)
        && (before === null || isText(before, 300)) && (around === null || isTime(around))
        ? {
          kind: 'log', source, find, level, before, around,
        } : null;
    }
    case 'requests': {
      const {
        host, cause, origin, network, text, from, before, to, snapshot, path, country,
      } = asked;
      if (to !== undefined && (!isTime(to) || !isTime(from) || to <= from)) return null;
      if (snapshot !== undefined && snapshot !== null && !isText(snapshot, 2000)) return null;
      if (path !== undefined && path !== null
        && (!isText(path, 2000) || !path.startsWith('/') || /[?#]/u.test(path))) return null;
      if (country !== undefined && country !== null
        && (typeof country !== 'string' || !/^[A-Z]{2}$/u.test(country))) return null;
      return (host === null || isText(host, 100)) && (cause === null || one(causes, cause))
        && (origin === null || one(kinds, origin)) && (network === null || isOrigin(network))
        && isText(text, 200) && isTime(from) && (before === null || isTime(before))
        ? {
          kind: 'requests',
          host,
          cause,
          network: network !== null && !isNetwork(network) ? networkOf(network) : network,
          text,
          from,
          before,
          origin,
          ...(to === undefined ? {} : { to }),
          ...(snapshot === undefined ? {} : { snapshot }),
          ...(path === undefined ? {} : { path }),
          ...(country === undefined ? {} : { country }),
        } : null;
    }
    default:
      return null;
  }
}

import { isNetwork } from './guard.ts';
import { logSources, type LogSource } from './log-sources.ts';
import type { LogAsk } from './logs.ts';
import type { Cause, OriginKind } from './origins.ts';
import type { RequestAsk } from './requests.ts';

/** What a page may ask of the server (040, plan 5). There is no other question. */
export type Ask =
  | { kind: 'history'; keys: string[]; from: number; to: number }
  | { kind: 'process'; pid: number }
  | { kind: 'plan'; id: string }
  | { kind: 'nginx-files' }
  | { kind: 'origin'; network: string }
  | { kind: 'ci-run'; id: string }
  | { kind: 'trace'; code: string }
  | { kind: 'data' }
  | ({ kind: 'log' } & LogAsk)
  | ({ kind: 'requests' } & RequestAsk);
export type Told = { ok: true; value: unknown } | { ok: false; message: string };

const causes: readonly (Cause | 'errors')[] = ['errors', 'fine', 'probe', 'gave-up', 'broken-link', 'not-found', 'limited', 'refused', 'entry', 'too-large', 'late', 'failed'];
const kinds: readonly OriginKind[] = ['person', 'robot', 'attack', 'own'];
const longestDays = 92;

const isTime = (value: unknown): value is number => (
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < 1e14);
const isText = (value: unknown, longest: number): value is string => (
  typeof value === 'string' && value.length <= longest);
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
      return Number.isInteger(asked.pid) && Number(asked.pid) > 0 ? { kind: 'process', pid: Number(asked.pid) } : null;
    case 'plan':
      return typeof asked.id === 'string' && /^-?\d{1,20}$/u.test(asked.id) ? { kind: 'plan', id: asked.id } : null;
    case 'ci-run':
      return typeof asked.id === 'string' && /^\d{1,20}$/u.test(asked.id) ? { kind: 'ci-run', id: asked.id } : null;
    case 'trace':
      return typeof asked.code === 'string' && /^[\w-]{8,64}$/u.test(asked.code) ? { kind: 'trace', code: asked.code } : null;
    case 'origin':
      return isNetwork(asked.network) ? { kind: 'origin', network: asked.network } : null;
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
        host, cause, origin, network, text, from, before,
      } = asked;
      return (host === null || isText(host, 100)) && (cause === null || one(causes, cause))
        && (origin === null || one(kinds, origin)) && (network === null || isNetwork(network))
        && isText(text, 200) && isTime(from) && (before === null || isTime(before))
        ? {
          kind: 'requests', host, cause, network, text, from, before, origin,
        } : null;
    }
    default:
      return null;
  }
}

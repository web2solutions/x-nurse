import EvidenceLocation, { type EvidenceTarget } from './evidence.ts';
import type { Problem, ProblemFamily } from './problems.ts';
import { units, type ServiceKey } from './services.ts';

/** Only machine-owned legacy keys and unambiguous typed destinations establish rule coverage. */
export default class ProblemFamilyResolver {
  static #family(value: unknown): ProblemFamily | undefined {
    const known: readonly string[] = ['disk', 'backup', 'certificates', 'jobs', 'pages', 'release',
      'queries', 'requests', 'incidents', 'firewall', 'mail'];
    if (typeof value !== 'string') return undefined;
    if (known.includes(value)) return value as ProblemFamily;
    const service = /^service:([a-z]+)$/u.exec(value)?.[1];
    return service && Object.hasOwn(units, service) ? `service:${service as ServiceKey}` : undefined;
  }

  static #key(key: string): ProblemFamily | undefined {
    if (key === 'disk' || key === 'backup') return key;
    if (key === 'guard') return 'firewall';
    if (key === 'mail:stuck' || key === 'mail:deaf') return 'mail';
    const service = /^down:([a-z]+)$/u.exec(key)?.[1];
    if (service && Object.hasOwn(units, service)) return `service:${service as ServiceKey}`;
    if (/^query:-?\d{1,20}$/u.test(key)) return 'queries';
    if (/^job:[\w.@-]{1,200}$/u.test(key)) return 'jobs';
    if (/^release:(?:[a-f\d]{7,64})?$/iu.test(key)) return 'release';
    if (/^error:[^|]+\|[^|]*\|[^\r\n]*$/u.test(key)) return 'incidents';
    if (key.startsWith('page:') && EvidenceLocation.read({
      screen: 'problemas', kind: 'page', path: key.slice(5),
    })) return 'pages';
    if (key.startsWith('certificate:') && EvidenceLocation.read({
      screen: 'nginx', kind: 'host', host: key.slice(12),
    })) return 'certificates';
    const request = /^(?:link|failed|late):([^/]+)(\/.*)$/u.exec(key);
    if (request && EvidenceLocation.read({
      screen: 'acessos',
      kind: 'requests',
      host: request[1],
      path: request[2],
      cause: null,
      from: 0,
      to: 1,
    })) return 'requests';
    return undefined;
  }

  static #targetKey(target: EvidenceTarget | null): string | undefined {
    if (!target) return undefined;
    switch (target.kind) {
      case 'service': return `down:${target.service}`;
      case 'query': return `query:${target.id}`;
      case 'backup': return 'backup';
      case 'requests': {
        if (target.host === null || target.path === null) return undefined;
        if (target.cause === 'broken-link') return `link:${target.host}${target.path}`;
        return target.cause === 'failed' || target.cause === 'late'
          ? `${target.cause}:${target.host}${target.path}` : undefined;
      }
      case 'firewall': return 'guard';
      case 'page': return `page:${target.path}`;
      case 'release': return `release:${target.commit ?? ''}`;
      case 'host': return target.screen === 'servidor' && target.measure === 'disk' ? 'disk' : undefined;
      default: return undefined;
    }
  }

  static read(problem: Problem): ProblemFamily | undefined {
    // An aggregate has several causes. Its complete member ledger is evaluated by Tickets.
    if (problem.key.startsWith('rest:')) return undefined;
    const explicit = ProblemFamilyResolver.#family(problem.family);
    if (explicit) return explicit;
    const key = ProblemFamilyResolver.#key(problem.key);
    const targetKey = ProblemFamilyResolver.#targetKey(EvidenceLocation.read(problem.target));
    const target = targetKey ? ProblemFamilyResolver.#key(targetKey) : undefined;
    if (key && targetKey && problem.key !== targetKey) return undefined;
    return key ?? target;
  }

  /** A legacy alias is present while its exact current cause is present, not merely its family. */
  static identity(problem: Problem): string | undefined {
    if (!ProblemFamilyResolver.read(problem)) return undefined;
    if (ProblemFamilyResolver.#key(problem.key)) return problem.key;
    return ProblemFamilyResolver.#targetKey(EvidenceLocation.read(problem.target));
  }
}

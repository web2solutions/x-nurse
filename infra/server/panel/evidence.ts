import { logSources, type LogSource } from './log-sources.ts';
import type { Cause, CauseGroup } from './origins.ts';
import { units, type ServiceKey } from './services.ts';

export type PanelScreen = 'geral' | 'problemas' | 'acessos' | 'firewall' | 'logs' | 'servidor'
| 'postgresql' | 'dados' | 'nginx' | 'deploy' | 'carga' | 'email';
export type EvidenceTarget =
  | { screen: 'acessos'; kind: 'requests'; host: string | null; path: string | null;
    cause: Cause | CauseGroup | null; from: number; to: number }
  | { screen: 'acessos'; kind: 'request'; id: number }
  | { screen: 'acessos'; kind: 'origin'; network: string }
  | { screen: 'firewall'; kind: 'firewall' }
  | { screen: 'firewall'; kind: 'origin-list'; list: 'attacks' | 'closed' }
  | { screen: 'servidor'; kind: 'service'; service: ServiceKey }
  | { screen: 'servidor'; kind: 'process'; pid: number; startedAt: number | null }
  | { screen: 'servidor'; kind: 'cpu'; id: string }
  | { screen: 'servidor'; kind: 'job'; job: string }
  | { screen: 'servidor'; kind: 'host'; measure: 'cpu' | 'memory' | 'disk' | 'network' }
  | { screen: 'postgresql'; kind: 'query'; id: string }
  | { screen: 'postgresql'; kind: 'backup' }
  | { screen: 'logs'; kind: 'log'; source: LogSource; find: string; at: number | null;
    /** The place of one line in its log, to find it among the ones around it. */
    line?: string }
  | { screen: 'logs'; kind: 'trace'; code: string }
  | { screen: 'nginx'; kind: 'host'; host: string }
  | { screen: 'deploy'; kind: 'release'; commit: string | null; at: number | null }
  | { screen: 'carga'; kind: 'load'; at: number }
  | { screen: 'carga'; kind: 'ci-run'; id: string }
  | { screen: 'problemas'; kind: 'page'; path: string };
type EvidenceKind = EvidenceTarget['kind'];

/** 040/FR-026: the tab that shows each evidence. A new kind without a place does not compile. */
const tabs: Readonly<Record<EvidenceKind, string | null>> = {
  requests: 'pedidos',
  request: 'pedidos',
  origin: null,
  firewall: 'bloqueados',
  'origin-list': 'bloqueados',
  service: 'servicos',
  process: 'processos',
  cpu: 'resumo',
  job: 'tarefas',
  host: null,
  query: 'consultas',
  backup: 'copias',
  log: 'linhas',
  trace: 'pedido',
  release: null,
  load: 'capacidade',
  'ci-run': 'ci',
  page: null,
};

export type EvidenceMode = 'summary' | 'full';

/** 040/FR-022: a read-only destination shared by stored incidents and browser links. */
export default class EvidenceLocation {
  static readonly #causes: readonly (Cause | CauseGroup)[] = ['errors', 'ours', 'fine', 'probe', 'gave-up', 'broken-link', 'not-found', 'limited', 'refused', 'entry', 'too-large', 'late', 'failed'];

  static readonly #detailKeys = ['evidencia', 'visao', 'id', 'alvo', 'servico', 'pid', 'inicio', 'consulta', 'fonte', 'busca', 'instante', 'commit', 'execucao', 'medida', 'lista', 'tarefa', 'linha'];

  static #record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  static #text(value: unknown, limit: number): value is string {
    return typeof value === 'string' && value.length <= limit
      && [...value].every((character) => character.charCodeAt(0) >= 32
        && character.charCodeAt(0) !== 127);
  }

  static #time(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 1e14;
  }

  static #id(value: unknown): value is number {
    return EvidenceLocation.#time(value) && value > 0;
  }

  static #host(value: unknown): value is string {
    return EvidenceLocation.#text(value, 100) && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/iu.test(value);
  }

  static #path(value: unknown): value is string {
    return EvidenceLocation.#text(value, 2000) && value.startsWith('/') && !/[?#]/u.test(value);
  }

  static #network(value: unknown): value is string {
    if (!EvidenceLocation.#text(value, 80)) return false;
    const address = value.replace(/\/64$/u, '');
    if (address.includes(':')) {
      if (!/^[a-f\d:]+$/iu.test(address)) return false;
      try {
        return new URL(`http://[${address}]/`).hostname.length > 2;
      } catch {
        return false;
      }
    }
    return !value.includes('/') && /^(?:\d{1,3}\.){3}\d{1,3}$/u.test(address)
      && address.split('.').every((part) => Number(part) <= 255);
  }

  static read(value: unknown): EvidenceTarget | null {
    if (!EvidenceLocation.#record(value)) return null;
    const { screen, kind } = value;
    switch (kind) {
      case 'requests': {
        const {
          host, path, cause, from, to,
        } = value;
        return screen === 'acessos' && (host === null || EvidenceLocation.#host(host))
          && (path === null || EvidenceLocation.#path(path))
          && (cause === null || EvidenceLocation.#causes.some((known) => known === cause))
          && EvidenceLocation.#time(from) && EvidenceLocation.#time(to) && to > from
          ? {
            screen, kind, host, path, cause: cause as Cause | CauseGroup | null, from, to,
          } : null;
      }
      case 'request':
        return screen === 'acessos' && EvidenceLocation.#id(value.id)
          ? { screen, kind, id: value.id } : null;
      case 'origin':
        return screen === 'acessos' && EvidenceLocation.#network(value.network)
          ? { screen, kind, network: value.network } : null;
      case 'firewall':
        // The firewall had no screen of its own, and stored problems still name the former one.
        return screen === 'firewall' || screen === 'acessos' ? { screen: 'firewall', kind } : null;
      case 'origin-list':
        return (screen === 'firewall' || screen === 'acessos') && (value.list === 'attacks' || value.list === 'closed')
          ? { screen: 'firewall', kind, list: value.list } : null;
      case 'service':
        return screen === 'servidor' && typeof value.service === 'string' && Object.hasOwn(units, value.service)
          ? { screen, kind, service: value.service as ServiceKey } : null;
      case 'job':
        return screen === 'servidor' && typeof value.job === 'string' && /^[a-z][a-z\d-]{0,60}$/u.test(value.job)
          ? { screen, kind, job: value.job } : null;
      case 'process':
        return screen === 'servidor' && EvidenceLocation.#id(value.pid)
          && (value.startedAt === null || EvidenceLocation.#time(value.startedAt))
          ? {
            screen, kind, pid: value.pid, startedAt: value.startedAt,
          } : null;
      case 'cpu':
        return screen === 'servidor' && typeof value.id === 'string' && /^cpu\.logical\.\d+$/u.test(value.id)
          ? { screen, kind, id: value.id } : null;
      case 'host':
        if (screen === 'nginx' && EvidenceLocation.#host(value.host)) {
          return { screen, kind, host: value.host };
        }
        return screen === 'servidor' && (value.measure === 'cpu' || value.measure === 'memory'
          || value.measure === 'disk' || value.measure === 'network')
          ? { screen, kind, measure: value.measure } : null;
      case 'query':
        return screen === 'postgresql' && typeof value.id === 'string' && /^-?\d{1,20}$/u.test(value.id)
          ? { screen, kind, id: value.id } : null;
      case 'backup':
        return screen === 'postgresql' ? { screen, kind } : null;
      case 'trace':
        return screen === 'logs' && typeof value.code === 'string' && /^[\w-]{8,64}$/u.test(value.code)
          ? { screen, kind, code: value.code } : null;
      case 'log':
        return screen === 'logs' && typeof value.source === 'string'
          && Object.hasOwn(logSources, value.source) && EvidenceLocation.#text(value.find, 200)
          && (value.at === null || EvidenceLocation.#time(value.at))
          ? {
            screen,
            kind,
            source: value.source as LogSource,
            find: value.find,
            at: value.at,
            ...(EvidenceLocation.#text(value.line, 300) && value.line !== '' ? { line: value.line } : {}),
          } : null;
      case 'release':
        return screen === 'deploy' && (value.commit === null || (typeof value.commit === 'string' && /^[a-f\d]{7,64}$/iu.test(value.commit)))
          && (value.at === null || EvidenceLocation.#time(value.at))
          ? {
            screen, kind, commit: value.commit, at: value.at,
          } : null;
      case 'load':
        return screen === 'carga' && EvidenceLocation.#time(value.at)
          ? { screen, kind, at: value.at } : null;
      case 'ci-run':
        return screen === 'carga' && typeof value.id === 'string' && /^\d{1,20}$/u.test(value.id)
          ? { screen, kind, id: value.id } : null;
      case 'page':
        return (screen === 'problemas' || screen === 'geral') && EvidenceLocation.#path(value.path)
          ? { screen: 'problemas', kind, path: value.path } : null;
      default:
        return null;
    }
  }

  static #tab(target: EvidenceTarget): string | null {
    if (target.kind === 'origin-list') return target.list === 'attacks' ? 'suspeitos' : 'bloqueados';
    if (target.kind === 'host') return target.screen === 'servidor' ? 'resumo' : 'enderecos';
    return tabs[target.kind];
  }

  static #params(target: EvidenceTarget, mode: EvidenceMode): URLSearchParams {
    const params = new URLSearchParams({ evidencia: target.kind });
    switch (target.kind) {
      case 'requests':
        if (target.host !== null) params.set('host', target.host);
        if (target.path !== null) params.set('path', target.path);
        if (target.cause !== null) params.set('causa', target.cause);
        params.set('de', String(target.from));
        params.set('ate', String(target.to));
        break;
      case 'request': case 'query': case 'ci-run': case 'cpu': params.set('id', String(target.id)); break;
      case 'origin': params.set('alvo', target.network); break;
      case 'origin-list': params.set('lista', target.list); break;
      case 'job': params.set('tarefa', target.job); break;
      case 'service': params.set('servico', target.service); break;
      case 'process':
        params.set('pid', String(target.pid));
        if (target.startedAt !== null) params.set('inicio', String(target.startedAt));
        break;
      case 'host':
        if (target.screen === 'nginx') params.set('alvo', target.host);
        else params.set('medida', target.measure);
        break;
      case 'trace': params.set('alvo', target.code); break;
      case 'log':
        params.set('fonte', target.source);
        params.set('busca', target.find);
        if (target.at !== null) params.set('instante', String(target.at));
        if (target.line !== undefined) params.set('linha', target.line);
        break;
      case 'release':
        if (target.commit !== null) params.set('commit', target.commit);
        if (target.at !== null) params.set('instante', String(target.at));
        break;
      case 'load': params.set('instante', String(target.at)); break;
      case 'page': params.set('path', target.path); break;
      default: break;
    }
    const tab = EvidenceLocation.#tab(target);
    if (tab !== null) params.set('aba', tab);
    params.set('visao', mode);
    return params;
  }

  static href(target: EvidenceTarget, mode: EvidenceMode = 'summary'): string {
    const valid = EvidenceLocation.read(target);
    if (valid === null) throw new Error('Invalid evidence destination');
    return `#${valid.screen}?${EvidenceLocation.#params(valid, mode)}`;
  }

  static fromHash(hash: string): EvidenceTarget | null {
    if (!hash.startsWith('#')) return null;
    const [screen, query] = hash.slice(1).split('?');
    const params = new URLSearchParams(query);
    const number = (key: string): number | null => {
      const value = params.get(key);
      return value === null || value.trim() === '' ? null : Number(value);
    };
    const kind = params.get('evidencia');
    return EvidenceLocation.read({
      screen,
      kind,
      host: kind === 'host' ? params.get('alvo') : params.get('host'),
      path: params.get('path'),
      cause: params.get('causa'),
      from: number('de'),
      to: number('ate'),
      id: kind === 'request' ? number('id') : params.get('id'),
      network: params.get('alvo'),
      list: params.get('lista'),
      service: params.get('servico'),
      pid: number('pid'),
      startedAt: number('inicio'),
      measure: params.get('medida'),
      source: params.get('fonte'),
      find: params.get('busca') ?? '',
      code: params.get('alvo'),
      at: number('instante'),
      commit: params.get('commit'),
      job: params.get('tarefa'),
      line: params.get('linha') ?? undefined,
    });
  }

  static mode(hash: string): EvidenceMode {
    return new URLSearchParams(hash.split('?')[1]).get('visao') === 'full' ? 'full' : 'summary';
  }

  static open(hash: string, target: EvidenceTarget): string {
    if (hash.slice(1).split('?')[0] !== target.screen) return EvidenceLocation.href(target);
    const clean = EvidenceLocation.close(hash);
    const params = new URLSearchParams(clean.split('?')[1]);
    EvidenceLocation.#params(target, 'summary').forEach((value, key) => params.set(key, value));
    return `#${target.screen}?${params}`;
  }

  static present(hash: string, mode: EvidenceMode): string {
    if (EvidenceLocation.fromHash(hash) === null) return hash;
    const [screen, query] = hash.split('?');
    const params = new URLSearchParams(query);
    params.set('visao', mode);
    return `${screen}?${params}`;
  }

  static close(hash: string): string {
    const [screen = '#geral', query] = hash.split('?');
    const params = new URLSearchParams(query);
    EvidenceLocation.#detailKeys.forEach((key) => params.delete(key));
    return params.size > 0 ? `${screen}?${params}` : screen;
  }
}

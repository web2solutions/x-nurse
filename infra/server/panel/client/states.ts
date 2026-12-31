import type { Live } from '../live.ts';
import type { EvidenceTarget } from '../evidence.ts';
import type { SiteKey } from '../nginx-settings.ts';
import {
  bytes, lasting, many, percent, short, speed, whole, type Tone,
} from './words.ts';

type State = readonly [string, Tone];
export type ServiceCard = {
  key: string;
  name: string;
  what: string;
  state: State;
  lines: string[];
  screen: string;
  target?: EvidenceTarget;
  address?: string;
  errors?: { count: number; host: string };
};

const day = 86_400_000;
const good = (words = 'No ar'): State => [words, 'good'];
const unread = (): State => ['Sem leitura', 'warn'];
export const share = (used: number, total: number) => (total === 0 ? 0 : (used / total) * 100);

/** Availability is individual: another collected unit cannot prove that this service answers. */
class Availability {
  static read(
    key: string,
    uptime: Partial<Live>['uptime'],
    services: Partial<Live>['services'],
    dependencies: readonly string[],
  ): State {
    const states = dependencies.map((dependency) => services?.[dependency]);
    if (uptime?.[key]?.up === false
      || states.some((state) => ['failed', 'inactive', 'deactivating'].includes(state ?? ''))) {
      return ['Fora do ar', 'bad'];
    }
    if (states.includes('activating')) return ['Iniciando', 'warn'];
    if (states.some((state) => state === 'reloading' || state === 'refreshing')) {
      return ['Atualizando', 'warn'];
    }
    if (states.includes('maintenance')) return ['Em manutenção', 'warn'];
    return uptime?.[key]?.up === true && states.every((state) => state === 'active')
      ? good() : unread();
  }
}

/** The apps of the product, each with the address that a visitor opens (035/AC-017.10). */
export function appsOf(
  {
    nginx, uptime, release, processes, services,
  }: Partial<Live>,
  now: number,
): ServiceCard[] {
  if (!nginx) {
    return [];
  }
  const card = (
    key: string,
    name: string,
    what: string,
    site: SiteKey,
    traffic: Live['nginx']['pages'],
    end = '/',
    service = '',
  ): ServiceCard => {
    const found = nginx.sites.find((each) => each.key === site)!;
    // The site has no instance that stays up, and it answers without Next: the files are of nginx.
    const stays = service === 'site' ? '' : service;
    const count = processes?.filter(
      (each) => each.service === stays && each.status === 'online',
    ).length;
    const stateOf = (): State => {
      if (key !== 'panel' && release?.current === null) {
        return ['Sem versão instalada', 'warn'];
      }
      if (!found.published) {
        return ['Endereço não ligado', 'warn'];
      }
      if (nginx.settings[`${site}.maintenance`] === true) {
        return ['Manutenção', 'warn'];
      }
      const dependencies = ['nginx', ...(stays !== '' ? [stays] : [])];
      if (key === 'panel') dependencies.push('panel');
      return Availability.read(key, uptime, services, dependencies);
    };
    const errors = traffic.refused + traffic.limited + traffic.failed;
    return {
      key,
      name,
      what: stays === '' || count === undefined ? what : `${what}, ${many(count, 'instância', 'instâncias')}`,
      state: stateOf(),
      address: found.published ? `https://${found.name}${end}` : undefined,
      screen: service === '' ? 'nginx' : 'servidor',
      target: { screen: 'nginx', kind: 'host', host: found.name },
      lines: [
        traffic.requests === 0
          ? 'Nenhum pedido em 15 min'
          : `${many(traffic.requests, 'pedido', 'pedidos')} em 15 min, ${speed(traffic.averageMs)} em média`,
        ...(found.certificateEnds === null
          ? []
          : [`Certificado por mais ${Math.floor((found.certificateEnds - now) / day)} dias`]),
      ],
      ...(errors > 0 ? { errors: { count: errors, host: found.name } } : {}),
    } as ServiceCard;
  };
  const traffic = (key: SiteKey) => nginx.sites.find((each) => each.key === key)!.traffic;
  return [
    card('site', 'Site', 'Páginas públicas', 'site', nginx.pages, '/', 'site'),
    card('app', 'Aplicativo', 'Cliente e profissional', 'site', nginx.app, '/app/'),
    card('api', 'API', 'Conta, dados e regras', 'api', traffic('api'), '/v1/health', 'api'),
    card('office', 'Backoffice', 'Operação interna', 'office', traffic('office')),
    card(
      'panel',
      'Painel',
      'Fora dos apps: responde mesmo com eles parados',
      'panel',
      traffic('panel'),
    ),
  ];
}

export function servicesOf(
  {
    host,
    database,
    nginx,
    uptime,
    services,
    cache,
    pages,
    backup,
    release,
    jobs,
    mailWaiting,
    mail,
  }: Partial<Live>,
  now: number,
): ServiceCard[] {
  const up = (key: string): State => {
    const dependencies = key === 'server' ? [] : [key];
    if (key === 'guard') dependencies.push('firewall');
    return Availability.read(key, uptime, services, dependencies);
  };
  const databaseState = up('database');
  const disk = host?.disks[0];
  const slow = database?.queries?.slow.length ?? 0;
  const deploy = (): State => {
    if (!release) return unread();
    if (release.running) {
      return ['Instalando', 'warn'];
    }
    if (release.newest?.state === 'failed' || release.newest?.state === 'refused') {
      return ['Falhou', 'bad'];
    }
    return release.automatic ? good('Ligado') : ['Pausado', 'warn'];
  };
  const pagesState = (): State => {
    if (pages === undefined) return unread();
    if (pages === null) {
      return ['Versão antiga', 'warn'];
    }
    if (pages.failures.length > 0) {
      return [many(pages.failures.length, 'falha', 'falhas'), 'bad'];
    }
    return pages.running ? ['Gerando', 'good'] : good('Em dia');
  };
  const pageLines = (): string[] => {
    if (pages === undefined) return ['Sem leitura das páginas'];
    if (pages === null) return ['A versão em uso monta cada página na hora'];
    return [pages.running ? `${whole(pages.running.done)} de ${whole(pages.running.total)} feitas`
      : `${whole(pages.count)} páginas prontas`];
  };
  const mailLine = (): string => {
    if (mailWaiting === undefined) return 'Fila sem leitura';
    const queue = mailWaiting === 0 ? 'Fila vazia' : `${mailWaiting} na fila`;
    return mail ? `${queue} · ${mail.received} recebidos em 24 h` : queue;
  };
  const copyState = (): State => {
    if (backup === undefined) return unread();
    return backup !== null && now - backup.at < 2 * day ? good('Em dia') : ['Atrasada', 'bad'];
  };
  const copyLine = (): string => {
    if (backup === undefined) return 'Cópia sem leitura';
    return backup === null ? 'Nenhuma cópia neste servidor'
      : `Há ${lasting(now - backup.at)}, ${bytes(backup.bytes)}`;
  };
  const jobsState = (): State => {
    if (!jobs) return unread();
    return jobs.failed.length > 0 ? [many(jobs.failed.length, 'falhou', 'falharam'), 'bad']
      : good('Em dia');
  };
  return [
    {
      key: 'server',
      name: 'Servidor',
      what: 'Máquina inteira',
      screen: 'servidor',
      target: { screen: 'servidor', kind: 'host', measure: 'cpu' },
      state: up('server'),
      lines: host && disk ? [
        `Ligado há ${lasting(now - host.bootedAt)}`,
        `CPU ${percent(host.cpuPercent)}, memória ${percent(share(host.memory.usedBytes, host.memory.totalBytes))}, disco ${percent(share(disk.usedBytes, disk.totalBytes))}`,
      ] : ['Sem leitura dos recursos do servidor'],
    },
    {
      key: 'nginx',
      name: 'nginx',
      what: 'Porta de entrada',
      screen: 'nginx',
      target: { screen: 'servidor', kind: 'service', service: 'nginx' },
      state: up('nginx'),
      lines: nginx ? [
        nginx.status
          ? many(nginx.status.active, 'conexão aberta', 'conexões abertas')
          : 'Sem resposta',
        nginx.passing
          ? `${whole(Object.values(nginx.passing.parts).reduce((sum, { requests }) => sum + requests, 0) / nginx.passing.minutes)} pedidos por minuto`
          : 'Medindo o ritmo',
      ] : ['Sem leitura do nginx'],
    },
    {
      key: 'database',
      name: 'PostgreSQL',
      what: 'Banco do produto',
      screen: 'postgresql',
      target: { screen: 'servidor', kind: 'service', service: 'database' },
      state:
        databaseState[1] === 'good' && slow > 0
          ? [many(slow, 'consulta lenta', 'consultas lentas'), 'warn']
          : databaseState,
      lines:
        database === null || database === undefined
          ? ['Sem leitura']
          : [
            `${whole(database.connections.active + database.connections.idle + database.connections.held)} de ${database.connections.most} conexões`,
            `${bytes(database.sizeBytes)} de dados`,
          ],
    },
    {
      key: 'cache',
      name: 'Redis',
      what: 'Respostas prontas da API',
      screen: 'servidor',
      target: { screen: 'servidor', kind: 'service', service: 'cache' },
      state: up('cache'),
      lines:
        cache === null || cache === undefined
          ? [cache === null ? 'Sem ele a API lê direto do banco' : 'Sem leitura do cache']
          : [
            `${whole(cache.entries)} respostas, ${bytes(cache.usedBytes)} de ${bytes(cache.mostBytes)}`,
            cache.hitPercent === null
              ? 'Nenhuma leitura ainda'
              : `${percent(cache.hitPercent)} das leituras sem ir ao banco`,
          ],
    },
    {
      key: 'guard',
      name: 'Proteção',
      what: 'Firewall e fail2ban',
      screen: 'acessos',
      target: { screen: 'firewall', kind: 'firewall' },
      state: up('guard'),
      lines: ['Fecha quem ataca, por mais tempo a cada volta'],
    },
    {
      key: 'mail',
      name: 'E-mail do servidor',
      what: 'Fila de saída',
      screen: 'servidor',
      target: { screen: 'servidor', kind: 'service', service: 'mail' },
      state: up('mail'),
      lines: [mailLine()],
    },
    {
      key: 'data',
      name: 'pg-view',
      what: 'Aba Dados',
      screen: 'dados',
      target: { screen: 'servidor', kind: 'service', service: 'data' },
      state: up('data'),
      lines: ['Só lê o que um visitante pode ver'],
    },
    {
      key: 'pages',
      name: 'Páginas do site',
      what: 'Arquivos prontos',
      screen: 'problemas',
      state: pagesState(),
      lines: pageLines(),
    },
    {
      key: 'backup',
      name: 'Cópia do banco',
      what: 'Todo dia às 3h',
      screen: 'postgresql',
      target: { screen: 'postgresql', kind: 'backup' },
      state: copyState(),
      lines: [copyLine()],
    },
    {
      key: 'deploy',
      name: 'Deploy automático',
      what: `Em uso: ${short(release?.current)}`,
      screen: 'deploy',
      ...(release?.newest ? {
        target: {
          screen: 'deploy', kind: 'release', commit: release.newest.commit, at: release.newest.at,
        } as const,
      } : {}),
      state: deploy(),
      lines: [`Na main: ${short(release?.newest?.commit)}`],
    },
    {
      key: 'jobs',
      name: 'Tarefas agendadas',
      what: 'Lembretes, limpezas, renovação',
      screen: 'servidor',
      state: jobsState(),
      lines: jobs ? [`${jobs.active} ligadas`, ...jobs.failed] : ['Sem leitura das tarefas'],
    },
  ];
}

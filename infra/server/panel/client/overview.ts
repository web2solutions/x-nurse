import { suggestionsOf } from '../advice.ts';
import type { Snapshot } from '../metrics.ts';
import type { SiteKey } from '../nginx-settings.ts';
import type { Traffic } from '../views.ts';
import { formatBytes, formatTime } from './charts.ts';
import {
  at, decimal, newChip, setChip, short, whole,
} from './screen.ts';

type State = readonly [string, 'good' | 'warn' | 'bad'];
type Card = {
  name: string; state: State; lines: readonly string[]; screen: string; address?: string;
  open?: boolean;
};

const day = 24 * 60 * 60_000;
const good = (words = 'No ar'): State => [words, 'good'];

function linesOf(traffic: Traffic): string {
  return traffic.requests === 0 ? 'Nenhum pedido em 15 min'
    : `${whole(traffic.requests)} ${traffic.requests === 1 ? 'pedido' : 'pedidos'} em 15 min, ${whole(traffic.failed)} com erro, ${whole(traffic.averageMs)} ms`;
}

/** The apps of the product, each with the address that a visitor opens (035/AC-017.10). */
export function appsOf({
  nginx, services, release, processes, at: now,
}: Snapshot): Card[] {
  const card = (
    name: string,
    key: SiteKey,
    route: string,
    traffic: Traffic,
    service: 'api' | 'site' | null,
    end = '/',
  ): Card => {
    const site = nginx.sites.find((each) => each.key === key)!;
    const running = processes.filter((each) => (
      each.service === service && each.status === 'online')).length;
    const stateOf = (): State => {
      if (key === 'panel') {
        return good();
      }
      if (release.current === null) {
        return ['Sem versão instalada', 'warn'];
      }
      if (service !== null && (services[service] !== 'active' || running === 0)) {
        return ['Parado', 'bad'];
      }
      if (!site.published) {
        return ['Endereço não ligado', 'warn'];
      }
      if (services.nginx !== 'active') {
        return ['Fora do ar', 'bad'];
      }
      return nginx.settings[`${key}.maintenance`] === true ? ['Manutenção', 'warn'] : good();
    };
    return {
      name,
      state: stateOf(),
      address: `https://${site.name}${end}`,
      open: site.published,
      screen: service === null ? 'nginx' : 'servidor',
      lines: [
        service === null ? route : `${route}, ${running} ${running === 1 ? 'instância' : 'instâncias'}`,
        linesOf(traffic),
        site.certificateEnds === null ? 'Este servidor ainda não atende este endereço'
          : `Certificado válido por ${Math.floor((site.certificateEnds - now) / day)} dias`,
      ],
    };
  };
  const traffic = (key: SiteKey) => nginx.sites.find((each) => each.key === key)!.traffic;
  return [
    card('Site', 'site', 'Páginas públicas, no PM2', nginx.pages, 'site'),
    card('Aplicativo', 'site', 'App do cliente e do profissional', nginx.app, null, '/app/'),
    card('API', 'api', 'Conta, dados e regras, no PM2', traffic('api'), 'api', '/v1/health'),
    card('Backoffice', 'office', 'Operação interna', traffic('office'), null),
    card('Painel', 'panel', 'Este painel, fora do PM2', traffic('panel'), null),
  ];
}

export function servicesOf({
  host, services, database, nginx, release, backup, jobs, mailWaiting, cache, pages, at: now,
}: Snapshot): Card[] {
  const stateOf = (name: string): State => (
    services[name] === 'active' ? good() : ['Parado', 'bad']);
  const disk = host.disks[0];
  const share = (used: number, total: number) => (total === 0 ? 0 : (used / total) * 100);
  const memory = share(host.memory.usedBytes, host.memory.totalBytes);
  const full = share(disk?.usedBytes ?? 0, disk?.totalBytes ?? 0);
  const tight = Math.max(memory, full) >= 90;
  const newest = release.newest?.state;
  const slow = database?.queries?.slow.length ?? 0;
  const databaseState = (): State => {
    if (services.database === 'active' && database === null) {
      return ['Não responde', 'bad'];
    }
    return services.database === 'active' && slow > 0
      ? [`${slow} ${slow === 1 ? 'consulta lenta' : 'consultas lentas'}`, 'warn'] : stateOf('database');
  };
  const nginxState = (): State => {
    if (services.nginx === 'active' && nginx.status === null) {
      return ['Não responde', 'bad'];
    }
    return services.nginx === 'active' && suggestionsOf(nginx).length > 0
      ? ['Limite a ajustar', 'warn'] : stateOf('nginx');
  };
  const deploy = (): State => {
    if (release.running) {
      return ['Em andamento', 'warn'];
    }
    if (newest === 'failed' || newest === 'refused') {
      return ['Falhou', 'bad'];
    }
    return release.automatic ? good('Ligado') : ['Pausado', 'warn'];
  };
  const pagesState = (): State => {
    if (pages === null) {
      return ['Ainda não usadas', 'warn'];
    }
    if (pages.failures.length > 0) {
      return [`${pages.failures.length} com falha`, 'warn'];
    }
    return pages.running ? ['Gerando', 'good'] : good('Em dia');
  };
  const pagesLines = (): string[] => {
    if (pages === null) {
      return ['A versão em uso monta cada página na hora'];
    }
    const [failed] = pages.failures;
    return [
      pages.running ? `${whole(pages.running.done)} de ${whole(pages.running.total)} feitas`
        : `${whole(pages.count)} páginas prontas${pages.endedAt === null ? '' : `, há ${formatTime(now - pages.endedAt)}`}`,
      failed ? `${failed.path}: gere de novo em Site, no backoffice` : 'Abrem sem usar o site nem o banco',
    ];
  };
  const recent = backup !== null && now - backup.at < 2 * day;
  return [
    {
      name: 'Servidor',
      screen: 'servidor',
      state: tight ? ['Quase cheio', 'bad'] : good(),
      lines: [
        `CPU ${host.cpuPercent === null ? 'medindo' : `${Math.round(host.cpuPercent)}%`}`,
        `Memória ${Math.round(memory)}%, disco ${Math.round(full)}%`,
      ],
    },
    {
      name: 'nginx',
      screen: 'nginx',
      state: nginxState(),
      lines: [
        `${nginx.status === null ? '—' : whole(nginx.status.active)} conexões`,
        nginx.requestsPerSecond === null ? 'Medindo' : `${decimal(nginx.requestsPerSecond)} pedidos por s`,
      ],
    },
    {
      name: 'PostgreSQL',
      screen: 'postgresql',
      state: databaseState(),
      lines: database === null ? ['Sem leitura'] : [
        `${database.connections.active + database.connections.idle + database.connections.held} de ${database.connections.most} conexões`,
        `${formatBytes(database.sizeBytes)}, no ar há ${formatTime(now - database.startedAt)}`,
      ],
    },
    {
      name: 'Páginas do site',
      screen: 'servidor',
      state: pagesState(),
      lines: pagesLines(),
    },
    {
      name: 'Redis',
      screen: 'servidor',
      state: services.cache === 'active' && cache === null ? ['Não responde', 'bad'] : stateOf('cache'),
      lines: cache === null ? ['Sem ele a API lê direto do banco'] : [
        `${formatBytes(cache.usedBytes)} de ${formatBytes(cache.mostBytes)}, ${whole(cache.entries)} respostas`,
        cache.hitPercent === null ? 'Nenhuma leitura ainda' : `${whole(cache.hitPercent)}% das leituras sem ir ao banco`,
      ],
    },
    {
      name: 'Cópia do banco',
      screen: 'postgresql',
      state: recent ? good('Em dia') : ['Sem cópia recente', 'warn'],
      lines: [backup === null ? 'Nenhuma cópia neste servidor'
        : `Há ${formatTime(now - backup.at)}, ${formatBytes(backup.bytes)}`],
    },
    {
      name: 'Deploy automático',
      screen: 'deploy',
      state: deploy(),
      lines: [`Em uso: ${short(release.current)}`, `Na main: ${short(release.newest?.commit ?? null)}`],
    },
    {
      name: 'Tarefas agendadas',
      screen: 'servidor',
      state: jobs.failed.length > 0 ? [`${jobs.failed.length} com falha`, 'bad'] : good(),
      lines: [`${jobs.active} ligadas`, ...jobs.failed],
    },
    {
      name: 'E-mail do servidor',
      screen: 'servidor',
      state: stateOf('mail'),
      lines: [mailWaiting === 0 ? 'Fila vazia' : `${mailWaiting} na fila`],
    },
    {
      name: 'Proteção de acesso',
      screen: 'nginx',
      state: services.guard === 'active' && services.firewall === 'active' ? good('Ligada') : ['Desligada', 'bad'],
      lines: ['fail2ban e firewall'],
    },
  ];
}

function newCard({
  name, state, lines, screen, address, open,
}: Card): HTMLElement {
  const card = document.createElement('article');
  card.className = 'card';
  const title = document.createElement('h3');
  title.append(name, newChip(...state));
  card.append(title);
  if (address) {
    const line = document.createElement('p');
    // Before this server answers for it, the address may still open something else.
    const target = document.createElement(open ? 'a' : 'span');
    target.className = 'address';
    target.textContent = address.replace('https://', '').replace(/\/$/u, '');
    if (target instanceof HTMLAnchorElement) {
      Object.assign(target, { href: address, target: '_blank', rel: 'noopener' });
    }
    line.append(target);
    card.append(line);
  }
  lines.forEach((text) => card.append(Object.assign(document.createElement('p'), {
    className: 'subtle', textContent: text,
  })));
  const more = Object.assign(document.createElement('a'), {
    href: `#${screen}`, textContent: 'Gerenciar', className: 'more',
  });
  more.setAttribute('aria-label', `Gerenciar ${name}`);
  card.append(more);
  return card;
}

const last = new Map<string, string>();

function setCards(id: string, cards: readonly Card[]): void {
  const next = JSON.stringify(cards);
  if (last.get(id) === next) {
    return;
  }
  last.set(id, next);
  // The keyboard stays where it was after the cards are made again.
  const area = at(id);
  const place = [...area.querySelectorAll('a')].indexOf(document.activeElement as HTMLAnchorElement);
  area.replaceChildren(...cards.map(newCard));
  if (place >= 0) {
    area.querySelectorAll('a')[place]?.focus();
  }
}

export function showOverview(snapshot: Snapshot): void {
  const apps = appsOf(snapshot);
  const services = servicesOf(snapshot);
  const all = [...apps, ...services];
  const bad = all.filter(({ state }) => state[1] === 'bad');
  const warn = all.filter(({ state }) => state[1] === 'warn');
  const [words, tone] = (bad.length > 0 && [`${bad.length} com problema`, 'bad'])
    || (warn.length > 0 && [`${warn.length} pedem atenção`, 'warn']) || ['Tudo no ar', 'good'];
  setChip(at('overview-state'), words!, tone!);
  at('overview-list').textContent = [...bad, ...warn]
    .map(({ name, state }) => `${name}: ${state[0].toLowerCase()}`).join('. ');
  setCards('overview-apps', apps);
  setCards('overview-services', services);
}

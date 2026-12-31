import type { Live } from '../../../live.ts';
import type { PassingPart } from '../../../passing.ts';
import EvidenceLocation from '../../../evidence.ts';
import {
  decimal, many, speed, whole, type Tone,
} from '../../words.ts';
import { hrefOf } from '../../shell/route.ts';
import { brands, type Brand } from './brands.ts';

type Node = {
  key: string; name: string; x: number; y: number; tone: Tone; lines: string[]; href: string;
  warn?: boolean; brand?: Brand; path?: string; height?: number; width?: number;
  /** The name and the number share one line. */
  flat?: boolean;
};
/** `perSecond` is null when nothing measures the link: it is then drawn still, and never guessed. */
type Link = {
  from: string;
  to: string;
  perSecond: number | null;
  warn?: boolean;
  broken?: boolean;
  down?: boolean;
  line?: string
};

const wide = 118;
const tall = 48;
/** Lucide drawings, as paths, for what is no program. */
const shapes = {
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20',
  shield: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01',
  pages: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7zM14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8',
} as const;
const pace = 45;
const perMinute = (perSecond: number) => {
  const value = perSecond * 60;
  return `${value > 0 && value < 10 ? decimal(value) : whole(value)}/min`;
};
const answer = (ms: number) => (ms < 1 ? '< 1 ms' : speed(ms));

/** One point stands for this many requests, the same in the whole drawing, so that the points can be compared. */
export const pointScale = (perSecond: readonly (number | null)[]): number => {
  const most = Math.max(0, ...perSecond.map((each) => each ?? 0));
  return 10 ** Math.max(0, Math.ceil(Math.log10(Math.max(most, 1e-9) / 6)));
};
export const allPassing = (state: Partial<Live>): number | null => (
  state.nginx?.passing
    ? Object.values(state.nginx.passing.parts).reduce((sum, { requests }) => sum + requests, 0)
    : null);

/** 040/FR-025: the way of a visit, from outside to the data. Each number and each link has its own measure. */
export default function TrafficMap({ state }: { state: Partial<Live> }) {
  const {
    nginx, uptime, database, cache, origins, services, units,
  } = state;
  const passing = nginx?.passing ?? null;
  const total = allPassing(state);
  const seconds = (passing?.minutes ?? 1) * 60;
  const rate = (part: PassingPart) => (passing ? passing.parts[part].requests / seconds : null);
  const failing = (part: PassingPart) => (passing?.parts[part].failed ?? 0) > 0;
  const toneOf = (key: string): Tone => {
    const view = uptime?.[key];
    if (!view) return 'calm';
    return view.up ? 'good' : 'bad';
  };
  const about = (part: PassingPart, key: string): string => {
    if (uptime?.[key]?.up === false) return 'Fora do ar';
    if (!passing) return 'Sem leitura';
    const { requests, failed, averageMs } = passing.parts[part];
    if (requests === 0) return 'Nenhum pedido';
    if (failed === requests) return requests === 1 ? 'O único falhou' : `Os ${whole(requests)} falharam`;
    return `${whole(requests)} · ${failed > 0 ? many(failed, 'falha', 'falhas') : answer(averageMs)}`;
  };
  const asked = (host: string | undefined) => hrefOf('acessos', { aba: 'pedidos', host });
  const service = (key: 'api' | 'site' | 'nginx' | 'database' | 'cache') => EvidenceLocation.href({ screen: 'servidor', kind: 'service', service: key });
  const nameOf = (key: string) => nginx?.sites.find((each) => each.key === key)?.name;
  const guarded = services?.guard === 'active' && services.firewall === 'active';
  const guard: Tone = guarded ? 'good' : 'bad';
  const down = (key: string) => uptime?.[key]?.up === false;
  // A program that runs and fails every request is not well.
  const broken = (which: PassingPart) => failing(which)
    && passing?.parts[which].failed === passing?.parts[which].requests;
  const part = (which: PassingPart, key: string) => ({ tone: broken(which) ? 'bad' as const : toneOf(key), lines: [about(which, key)], warn: failing(which) });
  // Next runs only while it makes pages, and no visit passes through it.
  const next = units?.find(({ key }) => key === 'site');
  const makes = (!next && 'Sem leitura')
    || (next!.state !== 'active' && 'Geração parada')
    || (next!.program === 'active' && 'Gerando páginas')
    || (next!.program === 'activating' && 'Iniciando')
    || 'Parado';
  const lookups = cache?.lookupsPerSecond ?? null;
  const commits = database?.commitsPerSecond ?? null;
  const open = database ? database.connections.active + database.connections.idle + database.connections.held : 0;
  const file = {
    x: 424, width: 204, height: 30, flat: true,
  };
  const program = {
    x: 424, width: 204, height: 40, flat: true,
  };
  const nodes: Node[] = [
    {
      key: 'out', name: 'Visitantes', x: 2, y: 96, tone: 'calm', lines: [passing ? many(passing.visitors, 'endereço', 'endereços') : 'Sem leitura'], href: '#acessos', path: shapes.users,
    },
    {
      key: 'firewall', name: 'Firewall', x: 134, y: 96, tone: services ? guard : 'calm', lines: [origins ? many(origins.closedTotal, 'bloqueado', 'bloqueados') : 'Sem leitura'], href: '#firewall', path: shapes.shield,
    },
    {
      key: 'nginx', name: 'nginx', x: 266, y: 88, height: 64, tone: toneOf('nginx'), lines: [total === null ? 'Sem leitura' : `${whole(total)} recebidos`, ...(passing ? [`${whole(passing.parts.nginx.requests)} pararam aqui`] : [])], href: '#nginx', brand: 'nginx',
    },
    {
      ...file, key: 'pages', name: 'Páginas', y: 20, ...part('pages', 'site'), href: asked(nameOf('site')), path: shapes.pages,
    },
    {
      ...file, key: 'app', name: 'Aplicativo', y: 54, ...part('app', 'nginx'), href: asked(nameOf('site')), path: shapes.phone,
    },
    {
      ...file, key: 'office', name: 'Backoffice', y: 88, ...part('office', 'nginx'), href: asked(nameOf('office')), path: shapes.globe,
    },
    {
      ...program, key: 'site', name: 'Next', y: 146, tone: next && next.state === 'failed' ? 'bad' : 'calm', lines: [makes], href: service('site'), brand: 'next',
    },
    {
      ...program, key: 'api', name: 'API', y: 194, ...part('api', 'api'), href: service('api'), brand: 'bun',
    },
    {
      key: 'cache', name: 'Redis', x: 670, y: 134, tone: toneOf('cache'), lines: [lookups === null ? 'Medindo' : `${perMinute(lookups)} buscas`], href: service('cache'), brand: 'redis',
    },
    {
      key: 'database', name: 'PostgreSQL', x: 670, y: 190, tone: toneOf('database'), lines: [database ? `${commits === null ? 'Medindo' : perMinute(commits)} · ${whole(open)} conex.` : 'Sem leitura'], href: '#postgresql', brand: 'postgresql',
    },
  ];
  const all = total === null ? null : total / seconds;
  const links: Link[] = [
    { from: 'out', to: 'firewall', perSecond: all },
    {
      from: 'firewall', to: 'nginx', perSecond: all, down: down('nginx'),
    },
    ...(['pages', 'app', 'office'] as const).map((key) => ({
      from: 'nginx', to: key, perSecond: rate(key), warn: failing(key), broken: broken(key), down: down('nginx'),
    })),
    {
      from: 'nginx', to: 'api', perSecond: rate('api'), warn: failing('api'), broken: broken('api'), down: down('api') || down('nginx'),
    },
    {
      from: 'site', to: 'api', perSecond: null, down: down('api'), line: 'M526 186V194',
    },
    {
      from: 'api', to: 'cache', perSecond: lookups, down: down('cache') || down('api'),
    },
    {
      from: 'api', to: 'database', perSecond: commits, down: down('database') || down('api'),
    },
  ];
  const each = pointScale(links.map(({ perSecond }) => perSecond));
  const at = (key: string) => nodes.find((node) => node.key === key)!;
  const middleOf = ({ y, height = tall }: Node) => y + height / 2;
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      <svg viewBox="0 0 790 240" className="block min-h-[200px] w-full flex-1 max-md:hidden" role="group" aria-label={`Caminho de uma visita nos últimos ${passing?.minutes ?? 5} minutos`}>
        {[['Arquivos: o nginx entrega sozinho', 1, 123], ['Programas', 128, 111]].map(([name, y, height]) => (
          <g key={name} aria-hidden="true">
            <rect x={416} y={y} width={220} height={height} rx={12} fill="none" stroke="var(--border)" strokeDasharray="3 4" />
            <text x={426} y={Number(y) + 13} fill="var(--muted-foreground)" fontSize={9}>{name}</text>
          </g>
        ))}
        {links.map(({
          from, to, perSecond, warn, broken: failed, down: cut, line: own,
        }) => {
          const [one, other] = [at(from), at(to)];
          const [x1, y1, x2, y2] = [one.x + (one.width ?? wide), middleOf(one), other.x, middleOf(other)];
          const middle = (x1 + x2) / 2;
          const line = own ?? `M${x1} ${y1}C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`;
          const color = ((cut || failed) && 'var(--bad)') || (perSecond === null && 'var(--muted-foreground)') || (warn && 'var(--warn)') || 'var(--chart-1)';
          const gap = perSecond ? Math.max(8, (pace * each) / perSecond) : 0;
          const share = all && perSecond ? Math.min(1, perSecond / all) : 0;
          return (
            <g key={`${from}${to}`} aria-hidden="true">
              <path d={line} fill="none" stroke={color} strokeWidth={perSecond === null || cut ? 1.5 : 2 + share * 10} strokeDasharray={perSecond === null || cut ? '2 5' : undefined} opacity={perSecond === null || cut ? 0.8 : 0.22} />
              {!cut && gap > 0 ? (
                <path d={line} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray={`0 ${gap}`} className="points" style={{ '--gap': `${gap}px`, animationDuration: `${gap / pace}s` } as React.CSSProperties} />
              ) : null}
            </g>
          );
        })}
        {nodes.map(({
          key, name, x, y, tone, lines, href, brand, path, warn, height = tall, width = wide, flat,
        }) => (
          <a key={key} href={href} className="map-node">
            <rect x={x} y={y} width={width} height={height} rx={10} fill="var(--muted)" stroke={tone === 'bad' ? 'var(--bad)' : 'var(--border)'} strokeWidth={tone === 'bad' ? 2 : 1} />
            <g transform={`translate(${x + 9} ${flat ? y + height / 2 - 7.5 : y + 8}) scale(0.63)`} fill={brand ? 'var(--foreground)' : 'none'} stroke={brand ? 'none' : 'var(--foreground)'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d={brand ? brands[brand] : path} />
            </g>
            <text x={x + 30} y={flat ? y + height / 2 + 4.5 : y + 20} fill="var(--foreground)" fontSize={12.5} fontWeight={600}>{name}</text>{' '}
            {lines.map((text, index) => <text key={text} x={flat ? x + width - 20 : x + 9} y={flat ? y + height / 2 + 4 : y + 38 + index * 16} textAnchor={flat ? 'end' : 'start'} fill={(tone === 'bad' && 'var(--bad)') || (warn && 'var(--warn)') || 'var(--muted-foreground)'} fontSize={10.5}>{text}</text>)}
            {tone === 'calm' ? null : <circle cx={x + width - 10} cy={flat ? y + height / 2 : y + 11} r={3.5} fill={tone === 'good' ? 'var(--good)' : 'var(--bad)'} />}
          </a>
        ))}
      </svg>
      <p className="m-0 flex flex-wrap gap-x-4 text-[11px] text-muted-foreground max-md:hidden">
        <span><i aria-hidden="true" className="mr-1.5 inline-block size-1.5 rounded-full bg-chart-1 align-middle" />1 ponto = {each === 1 ? '1 pedido, busca ou gravação' : `${whole(each)} pedidos, buscas ou gravações`}</span>
        <span>Tracejada: o Next consulta a API para gerar as páginas, sem medida. Nenhuma visita passa por ele.</span>
      </p>
      <ul className="grid gap-1.5 md:hidden" aria-label="Partes do servidor">
        {nodes.map(({
          key, name, lines, href, tone,
        }) => (
          <li key={key}><a href={href} className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-muted px-3 text-foreground no-underline">
            <span>{name}</span><span className={tone === 'bad' ? 'text-bad' : 'text-xs text-muted-foreground'}>{lines.join(' · ')}</span>
          </a></li>
        ))}
      </ul>
    </div>
  );
}

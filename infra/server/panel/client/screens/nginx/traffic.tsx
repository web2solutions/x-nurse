import {
  Cable, CircleSlash, Gauge, Route, Send, Timer, Waves,
} from 'lucide-react';
import type { NginxSettings } from '../../../nginx-settings.ts';
import type { NginxView } from '../../../views.ts';
import { TimeChart, useRange } from '../../chart.tsx';
import Ring from '../../components/charts/ring.tsx';
import TrafficMap, { allPassing } from '../../components/drawings/traffic-map.tsx';
import Donut from '../../components/widgets/donut.tsx';
import { Kpi, useSparks } from '../../components/widgets/kpi.tsx';
import { useLive } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { Board, Kpis, Panel } from '../../shell/shells.tsx';
import {
  bytes, speed, whole,
} from '../../words.ts';

export default function Traffic({ nginx, inUse }: { nginx: NginxView; inUse: NginxSettings }) {
  const state = useLive('nginx', 'uptime', 'database', 'cache', 'origins', 'services');
  const passing = allPassing(state);
  const [range] = useRange();
  const sparks = useSparks(['asked.all', 'nginx.connections', 'asked.p95'], range);
  const sum = (key: 'requests' | 'refused' | 'limited' | 'failed' | 'tooLarge' | 'late' | 'entryLimited' | 'bytes') => nginx.sites.reduce((all, { traffic }) => all + traffic[key], 0);
  const active = nginx.status?.active ?? 0;
  const most = Number(inUse['general.server']);
  const late = sparks['asked.p95']?.points.at(-1)?.[1] ?? null;
  const go = (at: number) => { window.location.hash = hrefOf('acessos', { aba: 'pedidos', em: at }); };
  const barred = sum('limited') + sum('tooLarge');
  const errors = (cause: string) => hrefOf('acessos', { aba: 'pedidos', causa: cause, tempo: 15 });
  return (
    <Board className="lg:grid-rows-[auto_minmax(280px,1.1fr)_minmax(240px,1fr)]">
      <Kpis>
        <Kpi range={range} icon={<Gauge />} label="Pedidos por minuto" href={hrefOf('acessos', { aba: 'pedidos' })} value={passing === null ? '—' : whole(passing / 5)} note="média de 5 min" spark={sparks['asked.all']} />
        <Kpi range={range} icon={<Cable />} label="Conexões abertas" href={hrefOf('nginx', { aba: 'limites', etapa: 'chegada' })} value={nginx.status ? whole(active) : '—'} note={`de ${whole(most)}`} spark={sparks['nginx.connections']} tone={active >= most * 0.7 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<Timer />} label="95% respondem em" href={hrefOf('acessos')} value={late === null ? '—' : speed(late)} spark={sparks['asked.p95']} good="down" tone={late !== null && late > 3000 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<CircleSlash />} label="Barrados em 15 min" href={hrefOf('nginx', { aba: 'limites', etapa: 'ritmo' })} value={whole(barred)} note="ritmo e tamanho" good="down" tone={barred > 0 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<Send />} label="Enviado em 15 min" href={hrefOf('nginx', { aba: 'enderecos' })} value={bytes(sum('bytes'))} />
      </Kpis>
      <Panel title="Caminho das visitas" icon={<Route />} className="lg:col-span-8" topics={['nginx']} note={passing === null ? undefined : `${whole(passing)} pedidos em 5 min`} help="Conta cada pedido dos últimos 5 minutos, pelo registro do nginx. O painel e as checagens do servidor não entram. As partes somam o total do nginx. Amarela: houve falha. Vermelha: tudo falhou, ou a parte está fora do ar. O que o firewall descarta não chega ao nginx e não é contado. As transações do PostgreSQL incluem as leituras do painel."><TrafficMap state={state} /></Panel>
      <Panel title="Conexões agora" icon={<Cable />} className="lg:col-span-4" topics={['nginx']} help="Uma conexão parada espera o próximo clique e quase não gasta. O nginx recusa novas quando chega ao limite.">
        <div className="grid h-full content-center gap-3">
          <Ring label={`${whole(active)} de ${whole(most)} conexões`} value={active} top={most}><strong className="text-2xl tabular-nums">{whole(active)}</strong><span className="text-[11px] text-muted-foreground">de {whole(most)}</span></Ring>
          <ul className="grid grid-cols-3 gap-2 text-center text-xs">{([['Lendo', nginx.status?.reading], ['Respondendo', nginx.status?.writing], ['Paradas', nginx.status?.waiting]] as const).map(([name, value]) => <li key={name} className="rounded-lg bg-muted/50 p-2"><strong className="block text-base tabular-nums">{value === undefined ? '—' : whole(value)}</strong><span className="text-muted-foreground">{name}</span></li>)}</ul>
        </div>
      </Panel>
      <Panel title="Tempo de resposta" icon={<Timer />} className="lg:col-span-4"><TimeChart fill title="Tempo de 95% das respostas" range={range} format={speed} series={[{ key: 'site.p95', name: 'Site' }, { key: 'api.p95', name: 'API' }]} onOpen={{ name: 'Clique para ver os pedidos', go }} /></Panel>
      <Panel title="Pedidos por endereço" icon={<Waves />} className="lg:col-span-4"><TimeChart fill title="Pedidos por minuto" range={range} format={whole} series={[{ key: 'site.rate', name: 'Site' }, { key: 'api.rate', name: 'API' }]} onOpen={{ name: 'Clique para ver os pedidos', go }} /></Panel>
      <Panel title="Sem página, por motivo" icon={<CircleSlash />} className="lg:col-span-4" note="15 min" topics={['nginx']}>
        <Donut
          label="Pedidos sem página por motivo"
          middle={<><strong className="text-xl tabular-nums">{whole(sum('refused') + sum('limited') + sum('failed'))}</strong><span className="text-[11px] text-muted-foreground">de {whole(sum('requests'))}</span></>}
          slices={[
            {
              key: 'failed', name: 'Falha nossa', value: Math.max(0, sum('failed') - sum('late')), color: 'var(--bad)', href: errors('failed'),
            },
            {
              key: 'late', name: 'Sem resposta a tempo', value: sum('late'), color: 'var(--chart-4)', href: errors('late'),
            },
            {
              key: 'limited', name: 'Pediu demais', value: Math.max(0, sum('limited') - sum('entryLimited')), color: 'var(--warn)', href: errors('limited'),
            },
            {
              key: 'entry', name: 'Tentou entrar demais', value: sum('entryLimited'), color: 'var(--chart-3)', href: errors('limited'),
            },
            {
              key: 'large', name: 'Grande demais', value: sum('tooLarge'), color: 'var(--chart-2)', href: errors('too-large'),
            },
            {
              key: 'refused', name: 'Não existe ou sem permissão', value: Math.max(0, sum('refused') - sum('tooLarge')), color: 'var(--muted-foreground)', href: errors('errors'),
            },
          ].filter(({ value }) => value > 0)}
        />
      </Panel>
    </Board>
  );
}

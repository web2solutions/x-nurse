import { useEffect, useRef } from 'react';
import {
  Eye, FileText, Globe, ListTree, MonitorCog, ShieldCheck, Smartphone, Zap, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { pausable, type NginxSettings, type SiteKey } from '../../../nginx-settings.ts';
import type { HostPassing } from '../../../passing.ts';
import type { RouteHow, RouteView } from '../../../routes.ts';
import type { NginxView, SiteView } from '../../../views.ts';
import Ring from '../../components/charts/ring.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { useSparks } from '../../components/widgets/kpi.tsx';
import Spark from '../../components/widgets/spark.tsx';
import { State } from '../../components/widgets/state.tsx';
import {
  Button, Popover, PopoverContent, PopoverTrigger, Switch,
} from '../../kit.ts';
import { useRange } from '../../chart.tsx';
import { useLive, useNow } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { perform, useBusy } from '../../shell/toasts.tsx';
import {
  bytes, lasting, many, percent, speed, whole,
} from '../../words.ts';
import { names, settingsDeed } from './settings.ts';

const icons: Readonly<Record<SiteKey, LucideIcon>> = {
  site: Smartphone, api: Zap, office: Globe, panel: MonitorCog,
};
const day = 86_400_000;

const hows: Readonly<Record<RouteHow, string>> = {
  files: 'Arquivos', program: 'Programa', redirect: 'Redireciona', refused: 'Recusa',
};

/** What nginx was told to do with each address of the host, and what it did in the last minutes. */
function Served({ routes, asked }: { routes: RouteView[]; asked: HostPassing | undefined }) {
  const count = (how: RouteHow) => routes.filter((route) => route.how === how).length;
  const summary = (Object.keys(hows) as RouteHow[]).filter((how) => count(how) > 0)
    .map((how) => `${count(how)} ${hows[how].toLowerCase()}`).join(' · ');
  return (
    <section aria-label="Como é servido" className="text-xs">
      <p className="m-0 text-muted-foreground">
        {asked ? `Em 5 min: ${whole(asked.files)} por arquivo · ${whole(asked.program)} por programa · ${whole(asked.alone)} só no nginx` : 'Pedidos sem leitura'}
      </p>
      <details>
        <summary className="cursor-pointer py-1">
          Como é servido:
          {' '}
          {routes.length === 0 ? 'sem leitura' : summary}
        </summary>
        <ul className="m-0 grid max-h-64 list-none gap-1 overflow-auto p-0">
          {routes.map((route) => (
            <li key={route.address} className="rounded-md bg-muted/50 px-2 py-1">
              <code className="block truncate" title={route.address}>{route.address}</code>
              <span className="block truncate text-muted-foreground" title={route.to}>{hows[route.how]}: {route.to}{route.cache ? ` · cache ${route.cache}` : ''}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** The public pages of the version in use, which nginx hands out. */
function Pages() {
  const { pages } = useLive('pages');
  const now = useNow();
  if (!pages) return <p className="m-0 text-xs text-muted-foreground">Páginas sem leitura</p>;
  return (
    <p className="m-0 text-xs text-muted-foreground">
      {many(pages.count, 'página em arquivo', 'páginas em arquivo')}
      {pages.endedAt === null ? '' : `, geradas há ${lasting(now - pages.endedAt)}`}
      {pages.running ? ` · gerando ${whole(pages.running.done)} de ${whole(pages.running.total)}` : ''}
      {pages.failures.length > 0 ? <span className="text-bad"> · {many(pages.failures.length, 'falhou', 'falharam')}</span> : null}
    </p>
  );
}

type HostProps = {
  site: SiteView; inUse: NginxSettings; on: boolean; asked: HostPassing | undefined;
};

function Host({
  site, inUse, on, asked,
}: HostProps) {
  const { traffic } = site;
  const now = useNow();
  const busy = useBusy()('nginx-settings');
  const [range] = useRange();
  const measured = site.key === 'site' || site.key === 'api';
  const sparks = useSparks(measured ? [`${site.key}.rate`] : [], range);
  const card = useRef<HTMLElement>(null);
  useEffect(() => { if (on) card.current?.scrollIntoView({ block: 'nearest' }); }, [on]);
  const Icon = icons[site.key];
  const key = `${site.key}.maintenance`;
  const paused = inUse[key] === true;
  const parts = [
    { name: 'Certo', value: Math.max(0, traffic.requests - traffic.refused - traffic.limited - traffic.failed), color: 'var(--good)' },
    { name: 'Recusado', value: traffic.refused, color: 'var(--muted-foreground)' },
    { name: 'Pediu demais', value: traffic.limited, color: 'var(--warn)' },
    { name: 'Falha nossa', value: traffic.failed, color: 'var(--bad)' },
  ];
  const errors = traffic.refused + traffic.limited + traffic.failed;
  const left = site.certificateEnds === null ? null : Math.max(0, Math.floor((site.certificateEnds - now) / day));
  return (
    <article ref={card} aria-label={site.name} data-on={on || undefined} className={cn('flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10', on && 'ring-2 ring-ring', paused && 'ring-warn/60')}>
      <header className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-10 place-items-center rounded-lg bg-muted"><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-medium">{names[site.key]}</h2><a className="text-xs" href={`https://${site.name}`} target="_blank" rel="noopener">{site.name}</a></div>
        <State tone={(paused && 'warn') || (site.published ? 'good' : 'warn')}>{(paused && 'Em manutenção') || (site.published ? 'Publicado' : 'Não ligado')}</State>
      </header>
      <div className="grid grid-cols-[1fr_auto] items-center gap-4">
        <div className="min-w-0">
          <dl className="grid grid-cols-3 gap-2">
            {([['Pedidos', whole(traffic.requests)], ['Resposta', speed(traffic.averageMs)], ['Enviado', bytes(traffic.bytes)]] as const).map(([label, words]) => <div key={label}><dt className="text-xs">{label}</dt><dd className="text-lg tabular-nums">{words}</dd></div>)}
          </dl>
          {measured ? <Spark className="mt-2 h-10" values={sparks[`${site.key}.rate`]?.points.map(([, average]) => average) ?? []} /> : <p className="mt-2 grid h-10 content-center border-b border-dashed text-xs text-muted-foreground">A mais lenta levou {speed(traffic.slowestMs)}</p>}
        </div>
        <div className="grid justify-items-center"><Ring size={92} label={left === null ? 'Sem certificado' : `Certificado: ${many(left, 'dia', 'dias')}`} value={left ?? 0} top={90} warn={2} bad={2}><strong className={cn('text-lg tabular-nums', left !== null && left < 14 && 'text-bad')}>{left ?? '—'}</strong><span className="text-[10px] text-muted-foreground">dias</span></Ring><span className="flex items-center gap-1 text-[11px] text-muted-foreground"><ShieldCheck aria-hidden="true" className="size-3" />certificado</span></div>
      </div>
      <div>
        <div role="img" aria-label={parts.map(({ name, value }) => `${name}: ${whole(value)}`).join(', ')} className="flex h-2.5 gap-px overflow-hidden rounded-full bg-muted">{traffic.requests > 0 ? parts.map(({ name, value, color }) => <span key={name} title={`${name}: ${whole(value)}`} style={{ flexGrow: value, background: color }} />) : null}</div>
        <p className="mt-1.5 text-xs text-muted-foreground">{traffic.requests === 0 ? 'Sem pedidos em 15 minutos' : `${percent((errors / traffic.requests) * 100, 1)} sem página em 15 minutos`}{traffic.failed > 0 ? <span className="text-bad"> · {many(traffic.failed, 'falha nossa', 'falhas nossas')}</span> : null}</p>
      </div>
      {site.key === 'site' ? <Pages /> : null}
      <Served routes={site.routes} asked={asked} />
      <footer className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
        <Button asChild variant="outline" size="sm"><a href={hrefOf('acessos', { aba: 'pedidos', host: site.name, tempo: 15 })}><ListTree aria-hidden="true" />Pedidos</a></Button>
        {errors > 0 ? <Button asChild variant="outline" size="sm"><a href={hrefOf('acessos', {
          aba: 'pedidos', host: site.name, causa: 'errors', tempo: 15,
        })}>Sem página: {whole(errors)}</a></Button> : null}
        <Button asChild variant="ghost" size="sm"><a href={hrefOf('nginx', { aba: 'arquivos', arquivo: site.name })}><FileText aria-hidden="true" />Arquivo</a></Button>
        {pausable.includes(site.key) ? (
          <span className="ml-auto flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="O que o visitante vê em manutenção"><Eye aria-hidden="true" /></Button></PopoverTrigger>
              <PopoverContent align="end" className="w-72 gap-2"><p className="text-xs text-muted-foreground">O visitante de {site.name} vê:</p><div className="rounded-lg bg-white p-4 text-black"><strong className="block text-lg">Voltamos em instantes</strong><span className="text-sm">O serviço está em manutenção.</span></div></PopoverContent>
            </Popover>
            <label className="flex items-center gap-2 text-[13px] text-foreground"><Switch checked={paused} disabled={busy} onCheckedChange={(checked) => { perform(settingsDeed(inUse, { ...inUse, [key]: checked }, checked ? `Colocar ${names[site.key]} em manutenção` : `Tirar ${names[site.key]} da manutenção`)); }} />Manutenção</label>
          </span>
        ) : <span className="ml-auto text-xs text-muted-foreground">Sem manutenção: é por aqui que você entra.</span>}
      </footer>
    </article>
  );
}

export default function Hosts({ nginx, inUse }: { nginx: NginxView; inUse: NginxSettings }) {
  const { target } = useInvestigation();
  const chosen = target?.kind === 'host' && target.screen === 'nginx' ? target.host : null;
  return (
    <div className="grid flex-1 content-start gap-3 overflow-auto p-3 sm:p-4 xl:grid-cols-2">
      {chosen !== null && !nginx.sites.some(({ name }) => name === chosen) ? <p role="status" className="text-[13px] text-warn xl:col-span-2">{chosen} não está mais na configuração.</p> : null}
      {nginx.sites.map((site) => (
        <Host
          key={site.key}
          site={site}
          inUse={inUse}
          on={site.name === chosen}
          asked={nginx.passing?.hosts[site.name]}
        />
      ))}
    </div>
  );
}

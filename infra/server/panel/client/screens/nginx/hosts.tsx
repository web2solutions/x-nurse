import { useEffect, useRef } from 'react';
import {
  Eye, FileText, Globe, ListTree, MonitorCog, ShieldCheck, Smartphone, Zap, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { pausable, type NginxSettings, type SiteKey } from '../../../nginx-settings.ts';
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
import { useNow } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { perform, useBusy } from '../../shell/toasts.tsx';
import {
  bytes, many, percent, speed, whole,
} from '../../words.ts';
import { names, settingsDeed } from './settings.ts';

const icons: Readonly<Record<SiteKey, LucideIcon>> = {
  site: Smartphone, api: Zap, office: Globe, panel: MonitorCog,
};
const day = 86_400_000;

function Host({ site, inUse, on }: { site: SiteView; inUse: NginxSettings; on: boolean }) {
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
      {nginx.sites.map((site) => <Host key={site.key} site={site} inUse={inUse} on={site.name === chosen} />)}
    </div>
  );
}

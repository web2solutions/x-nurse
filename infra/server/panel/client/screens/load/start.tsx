import { useState } from 'react';
import {
  CircleAlert, CircleCheck, Clock3, GitBranch, Server, Users,
} from 'lucide-react';
import { cn } from 'cn';
import { mostVisitors, stepSeconds, type LoadSize } from '../../../load-sizes.ts';
import { stepsUpTo } from '../../../load-steps.ts';
import { Button } from '../../kit.ts';
import { useLive } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { perform, type Deed } from '../../shell/toasts.tsx';
import { Config } from '../../shell/shells.tsx';
import {
  lasting, moment, percent, whole, type Tone,
} from '../../words.ts';
import { heldOf } from './words.ts';

function Choices<Value extends string | number>({
  label, does, value, options, onChange,
}: {
  label: string;
  does: string;
  value: Value;
  options: readonly { value: Value; name: string; note: string; disabled?: boolean }[];
  onChange: (value: Value) => void
}) {
  return (
    <section aria-label={label}><h3 className="text-sm font-medium">{label}</h3><p className="mb-2 text-[13px] text-muted-foreground">{does}</p>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {options.map((each) => <button key={each.value} type="button" disabled={each.disabled} aria-pressed={each.value === value} onClick={() => onChange(each.value)} className={cn('grid cursor-pointer gap-0.5 rounded-xl border bg-card p-3 text-left hover:border-ring disabled:cursor-not-allowed disabled:opacity-50', each.value === value && 'border-ring ring-1 ring-ring')}><strong className="text-lg leading-6 tabular-nums">{each.name}</strong><span className="text-xs text-muted-foreground">{each.note}</span></button>)}
      </div>
    </section>
  );
}

/** 040/FR-028: what the test will do, what it can cost, and what stops it, before it starts. */
export default function LoadStart() {
  const {
    ci: view, load, release, nginx, host,
  } = useLive('ci', 'load', 'release', 'nginx', 'host');
  const [size, setSize] = useState<LoadSize>({ visitors: 40, seconds: 20 });
  const [how, setHow] = useState<'server' | 'ci'>('server');
  const plan = stepsUpTo(size.visitors);
  const time = plan.length * size.seconds * 1000;
  const last = load?.history.find(({ steps }) => steps.length > 0);
  const held = heldOf(last);
  const broke = last?.steps.find((step) => !step.held);
  const ready = view?.stress === true && view.key;
  const risky = broke && size.visitors >= broke.visitors;
  const active = nginx?.status?.active ?? 0;
  const notes: { tone: Tone; words: string }[] = [
    ...(load?.now ? [{ tone: 'bad' as const, words: 'Outro teste está em andamento.' }] : []),
    ...(release?.running ? [{ tone: 'bad' as const, words: 'Um deploy está em andamento. O teste não começa agora.' }] : []),
    risky ? { tone: 'warn', words: `No teste de ${moment(last!.at)} o servidor parou de aguentar com ${whole(broke.visitors)}. Quem visita vai sentir.` }
      : { tone: 'good', words: held ? `O último teste aguentou ${whole(held.visitors)}.` : 'Ainda não há teste para comparar. Comece com 40.' },
    { tone: active > 60 ? 'warn' : 'good', words: `${whole(active)} conexões de verdade agora. ${active > 60 ? 'Prefira uma hora mais calma.' : 'É uma hora calma.'}` },
    ...((host?.cpuPercent ?? 0) > 60 ? [{ tone: 'warn' as const, words: `O processador já está em ${percent(host?.cpuPercent)}.` }] : []),
  ];
  const blocked = notes.some(({ tone }) => tone === 'bad') || (how === 'ci' && !ready);
  const deed: Deed = {
    action: how === 'server' ? 'load-start' : 'ci-start',
    name: `Testar até ${whole(size.visitors)} visitantes`,
    doing: 'Começando o teste…',
    done: how === 'server' ? 'O teste começou. Siga em Capacidade.' : 'O GitHub recebeu o pedido. A execução aparece em CI.',
    effect: `Leva cerca de ${lasting(time)}. Para sozinho se as páginas ficarem lentas.`,
    settings: size,
  };
  const most = Math.max(...plan);
  return (
    <Config
      side={(
        <div className="grid gap-4">
          <section aria-label="O que o teste faz" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h3 className="text-sm font-medium">O que vai acontecer</h3>
            <div className="mt-3 flex h-36 items-end gap-1.5" role="img" aria-label={`Degraus: ${plan.join(', ')} visitantes`}>
              {plan.map((visitors) => <span key={visitors} className="grid flex-1 content-end justify-items-center gap-1 text-[11px] tabular-nums">{visitors}<span className={cn('w-full rounded-t-md transition-all duration-300', broke && visitors >= broke.visitors ? 'bg-warn/70' : 'bg-chart-1/70')} style={{ height: `${10 + (visitors / most) * 100}px` }} /></span>)}
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {([[Clock3, lasting(time), 'no total'], [Users, whole(size.visitors), 'no fim'], [Server, whole(plan.length), 'degraus']] as const).map(([Icon, value, note]) => <div key={note} className="rounded-lg bg-muted/50 p-2"><Icon aria-hidden="true" className="mx-auto size-4 text-muted-foreground" /><dd className="text-base">{value}</dd><dt className="text-xs">{note}</dt></div>)}
            </dl>
            <p className="mt-3 text-[13px] text-muted-foreground">Visitantes de mentira abrem o site, o app e a API. O número dobra a cada degrau. O teste para sozinho quando 95% das respostas passam de 3 s, ou quando mais de 5% falham.</p>
          </section>
          <section aria-label="Antes de começar"><h3 className="mb-2 text-sm font-medium">Antes de começar</h3>
            <ul className="grid gap-2 text-[13px]">{notes.map(({ tone, words }) => { const Icon = tone === 'good' ? CircleCheck : CircleAlert; return <li key={words} className="flex gap-2"><Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', (tone === 'good' && 'text-good') || (tone === 'bad' ? 'text-bad' : 'text-warn'))} />{words}</li>; })}</ul></section>
        </div>
      )}
      bar={(
        <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-t bg-card px-4 py-2">
          <p className="mr-auto text-[13px] text-muted-foreground">Até <strong className="text-foreground">{whole(size.visitors)}</strong> visitantes, {size.seconds} s por degrau, {lasting(time)} no total</p>
          <Button disabled={blocked} onClick={async () => { const reply = await perform(deed); if (reply?.ok) window.location.hash = hrefOf('carga', { aba: how === 'server' ? 'capacidade' : 'ci' }); }}>Começar o teste</Button>
        </div>
      )}
    >
      <div className="grid max-w-4xl gap-6">
        <Choices label="Até quantos ao mesmo tempo" does="Pessoas com a página aberta e clicando, no mesmo instante." value={size.visitors} onChange={(visitors) => setSize({ ...size, visitors })} options={mostVisitors.map((each) => ({ value: each, name: whole(each), note: (broke && each >= broke.visitors && 'passa do que já aguentou') || (held && each <= held.visitors && 'já aguentou') || `${stepsUpTo(each).length} degraus` }))} />
        <Choices label="Quanto dura cada degrau" does="Mais tempo dá um número mais firme, e pesa por mais tempo." value={size.seconds} onChange={(seconds) => setSize({ ...size, seconds })} options={stepSeconds.map((each) => ({ value: each, name: `${each} s`, note: { 10: 'uma olhada', 20: 'o de sempre', 60: 'o mais firme' }[each] }))} />
        <Choices label="Por onde começar" does="O teste e o resultado são os mesmos." value={how} onChange={setHow} options={[{ value: 'server', name: 'Aqui', note: 'direto no servidor' }, {
          value: 'ci', name: 'GitHub', note: ready ? 'fica no histórico do CI' : (!view && 'perguntando ao GitHub') || (view?.stress ? 'falta a chave neste servidor' : 'o teste não está na main'), disabled: !ready,
        }]} />
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><GitBranch aria-hidden="true" className="size-4" />Cada teste fica guardado, para comparar com o próximo.</p>
      </div>
    </Config>
  );
}

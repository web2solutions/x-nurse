import { useEffect, useRef, useState } from 'react';
import {
  FileDiff, Lightbulb, RotateCcw, ShieldAlert, Sun, Undo2, Users, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { adviceOf } from '../../../advice.ts';
import { render, type NginxSettings } from '../../../nginx-settings.ts';
import {
  apply, profileOf, profiles, type Profile,
} from '../../../nginx-profiles.ts';
import type { NginxView } from '../../../views.ts';
import Burst from '../../components/charts/burst.tsx';
import Funnel from '../../components/charts/funnel.tsx';
import { Copied } from '../../components/widgets/log.tsx';
import { DeedButton } from '../../components/widgets/menu.tsx';
import {
  Button, Input, Slider,
} from '../../kit.ts';
import { useAsk } from '../../live.ts';
import { perform } from '../../shell/toasts.tsx';
import { usePart } from '../../shell/route.ts';
import {
  Config, Nothing, Panel, Views,
} from '../../shell/shells.tsx';
import { many, whole } from '../../words.ts';
import {
  changesOf, effectOf, fieldOf, labelOf, settingsDeed, stages, whoOf, withUnit,
} from './settings.ts';

const icons: Readonly<Record<Profile['key'], LucideIcon>> = { normal: Sun, event: Users, attack: ShieldAlert };

/** One value with all that is needed to choose it: in use, first, limits, use now, suggestion, and effect. */
function Setting({
  name, inUse, next, nginx, onChange,
}: { name: string; inUse: NginxSettings; next: NginxSettings; nginx: NginxView; onChange: (value: number) => void }) {
  const known = fieldOf(name);
  const value = Number(next[name]);
  const used = Number(inUse[name]);
  const first = Number(nginx.defaults[name]);
  const advice = adviceOf(name, used, nginx);
  const changed = value !== used;
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const typed = Number(text);
  const wrong = !Number.isInteger(typed) || typed < known.least || typed > known.most;
  const place = (each: number) => `${((each - known.least) / (known.most - known.least)) * 100}%`;
  const label = labelOf(name);
  return (
    <li className={cn('grid gap-2 rounded-xl border p-3', changed && 'border-ring/70 bg-primary/5')}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto text-sm font-medium">{label}{changed ? <span className="ml-2 rounded bg-primary/25 px-1.5 text-xs">{withUnit(name, used)} → {withUnit(name, value)}</span> : null}</h4>
        <span className="flex items-center gap-1.5">
          <Input
            aria-label={`${label}, valor`}
            aria-invalid={wrong || undefined}
            inputMode="numeric"
            className="h-8 w-20 text-right tabular-nums"
            value={text}
            onChange={({ target }) => {
              setText(target.value);
              const typing = Number(target.value);
              if (target.value !== '' && Number.isInteger(typing) && typing >= known.least && typing <= known.most) onChange(typing);
            }}
            onBlur={() => setText(String(value))}
          />
          <span className="w-12 text-xs text-muted-foreground">{known.unit}</span>
        </span>
      </div>
      <div className="relative pt-1 pb-4">
        <Slider
          aria-label={label}
          min={known.least}
          max={known.most}
          step={1}
          value={[value]}
          onValueChange={([each]) => { if (each !== undefined) onChange(each); }}
        />
        <span aria-hidden="true" className="absolute bottom-0 -translate-x-1/2 text-[11px] whitespace-nowrap text-muted-foreground" style={{ left: `clamp(24px, ${place(used)}, calc(100% - 28px))` }}>▲ em uso</span>
      </div>
      <p className="text-[13px]">{effectOf(name, next)}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {advice.use ? <span>{advice.use}</span> : null}
        {advice.suggest !== null && value !== advice.suggest ? <Button variant="outline" size="xs" onClick={() => onChange(advice.suggest!)}><Lightbulb aria-hidden="true" className="text-warn" />Usar {withUnit(name, advice.suggest)}</Button> : null}
        {value !== first ? <Button variant="ghost" size="xs" onClick={() => onChange(first)}><RotateCcw aria-hidden="true" />Padrão: {withUnit(name, first)}</Button> : null}
        {changed ? <Button variant="ghost" size="xs" onClick={() => onChange(used)}><Undo2 aria-hidden="true" />Desfazer</Button> : null}
        <span className="ml-auto">de {whole(known.least)} a {whole(known.most)}</span>
      </div>
      {advice.why ? <p className="text-xs text-warn">{advice.why}</p> : null}
    </li>
  );
}

type Line = { kind: 'same' | 'less' | 'more'; text: string; number: number };
/** Only a line with a value changes, or a block enters, so one pass over both files is enough. */
function compare(before: string, after: string): Line[] {
  const [one, other] = [before.split('\n'), after.split('\n')];
  const lines: Line[] = [];
  let [left, right] = [0, 0];
  while (left < one.length || right < other.length) {
    if (one[left] === other[right]) {
      lines.push({ kind: 'same', text: one[left] ?? '', number: left + 1 });
      left += 1;
      right += 1;
    } else {
      const again = other.indexOf(one[left] ?? '', right);
      const gone = one.indexOf(other[right] ?? '', left);
      if (left < one.length && right < other.length && again !== -1 && gone === -1 && again > right) {
        lines.push({ kind: 'more', text: other[right]!, number: right + 1 });
        right += 1;
      } else {
        if (left < one.length) lines.push({ kind: 'less', text: one[left]!, number: left + 1 });
        if (right < other.length) lines.push({ kind: 'more', text: other[right]!, number: right + 1 });
        left += 1;
        right += 1;
      }
    }
  }
  return lines;
}
export const fileOf = (path: string): string => path.split('/').at(-1)!.replace(/\.conf$/u, '');

/** The lines of the real files that this change writes (040/FR-028). */
function Diff({ next }: { next: NginxSettings }) {
  const { value, problem } = useAsk<{ name: string; text: string }[]>({ kind: 'nginx-files' });
  if (problem) return <p className="text-[13px] text-warn">{problem}</p>;
  const files = (value ?? []).flatMap(({ name, text }) => {
    const lines = compare(text, render(fileOf(name), text, next)).filter(({ kind }) => kind !== 'same');
    return lines.length > 0 ? [{ name, lines }] : [];
  });
  if (files.length === 0) return <p className="text-[13px] text-muted-foreground">Nenhuma linha dos arquivos muda.</p>;
  return (
    <div className="grid gap-3">
      {files.map(({ name, lines }) => (
        <figure key={name} className="overflow-hidden rounded-lg border">
          <figcaption className="flex items-center justify-between gap-2 bg-muted/60 px-2.5 py-1 font-mono text-[11px]"><span className="truncate" title={name}>{name}</span><Copied text={lines.map(({ kind, text }) => `${kind === 'more' ? '+' : '-'} ${text.trim()}`).join('\n')} /></figcaption>
          <div className="overflow-x-auto py-1 font-mono text-[11.5px] leading-5">
            {lines.map((line) => <div key={`${line.kind}${line.number}`} className={cn('flex gap-2 px-2.5 whitespace-pre', line.kind === 'less' ? 'bg-bad/12' : 'bg-good/12')}><span aria-hidden="true" className="w-7 shrink-0 text-right text-muted-foreground">{line.number}</span><span className={line.kind === 'less' ? 'text-bad' : 'text-good'}><span className="sr-only">{line.kind === 'less' ? 'Sai: ' : 'Entra: '}</span>{line.kind === 'less' ? '-' : '+'} {line.text.trim()}</span></div>)}
          </div>
        </figure>
      ))}
    </div>
  );
}

const rules = [
  {
    value: 'site', name: 'Site', rate: 'general.pages', burst: 'site.burst', perSecond: 1, asked: 300, words: 'Um visitante que abre 300 páginas de uma vez',
  },
  {
    value: 'api', name: 'API', rate: 'general.api', burst: 'api.burst', perSecond: 1, asked: 300, words: 'Um aplicativo que faz 300 pedidos de uma vez',
  },
  {
    value: 'entry', name: 'Entrada', rate: 'general.entry', burst: 'api.entry', perSecond: 60, asked: 60, words: 'Alguém que tenta 60 senhas de uma vez',
  },
] as const;

export type Draft = { base: NginxSettings; next: NginxSettings };

export default function Limits({
  nginx, inUse: read, draft, setDraft,
}: { nginx: NginxView; inUse: NginxSettings; draft: Draft | null; setDraft: (draft: Draft | null) => void }) {
  const [step, setStep] = usePart('etapa', 'ritmo');
  const [rule, setRule] = useState<string>('site');
  const [former, setFormer] = useState<Draft | null>(null);
  // What was applied here is in use before the next reading says so. Without it, the owner who goes on editing would
  // read that somebody else changed the values.
  const [written, setWritten] = useState<NginxSettings | null>(null);
  const known = JSON.stringify(read);
  useEffect(() => setWritten(null), [known]);
  const inUse = written ?? read;
  const body = useRef<HTMLDivElement>(null);
  const base = draft?.base ?? inUse;
  const next = draft?.next ?? inUse;
  const changes = changesOf(base, next);
  const conflict = draft !== null && changesOf(draft.base, inUse).length > 0;
  const current = profileOf(nginx.defaults, inUse);
  const picked = profileOf(nginx.defaults, next);
  const write = (values: NginxSettings) => {
    const all = { ...next, ...values };
    setDraft(changesOf(base, all).length === 0 ? null : { base, next: all });
  };
  const total = nginx.sites.reduce((sum, { traffic }) => sum + traffic.requests, 0);
  const of = (key: 'limited' | 'tooLarge' | 'late' | 'failed') => nginx.sites.reduce((sum, { traffic }) => sum + traffic[key], 0);
  const lost: Readonly<Record<string, number>> = { ritmo: of('limited'), envio: of('tooLarge'), servico: of('failed') };
  const chosen = rules.find(({ value }) => value === rule) ?? rules[0];
  const speedOf = (settings: NginxSettings) => ({
    rate: Number(settings[chosen.rate]) / chosen.perSecond,
    burst: Number(settings[chosen.burst]),
  });
  const shown = stages.find(({ key }) => key === step) ?? stages[1]!;
  return (
    <Config
      side={(
        <div className="grid gap-4">
          <Panel title={chosen.words} label="Quantos passam" tools={<Views label="Regra" value={rule} onChange={setRule} options={rules.map(({ value, name }) => ({ value, name }))} />}>
            <div className="h-44"><Burst label={`${chosen.words}: quantos pedidos passam por segundo`} now={speedOf(inUse)} next={speedOf(next)} asked={chosen.asked} /></div>
            <p className="mt-1 text-xs text-muted-foreground">A linha sobe de uma vez até a folga, depois no ritmo. {changes.length > 0 ? 'A tracejada é a regra de hoje.' : ''}</p>
          </Panel>
          <section aria-label="Linhas que mudam" className="grid gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium"><FileDiff aria-hidden="true" className="size-4 text-muted-foreground" />O que muda nos arquivos</h3>
            {changes.length === 0 ? <Nothing title="Nada mudou ainda">Mexa em um valor, ou escolha uma situação. As linhas reais aparecem aqui antes de aplicar.</Nothing> : (
              <>
                <p className="text-[13px]">Quem sente: <strong>{[...new Set(changes.map(whoOf))].join(', ')}</strong></p>
                <Diff next={next} />
              </>
            )}
          </section>
        </div>
      )}
      bar={(
        <div role="region" aria-label="Mudanças a aplicar" className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-t bg-card px-4 py-2">
          <p role="status" className="mr-auto text-[13px]">{(conflict && <span className="text-warn">Os valores do servidor mudaram enquanto você editava. O seu rascunho continua aqui.</span>)
            || (changes.length > 0 ? <strong>{many(changes.length, 'valor muda', 'valores mudam')}</strong> : <span className="text-muted-foreground">{current ? `Em uso: ${current.name}` : 'Em uso: valores seus'}</span>)}</p>
          {former && changes.length === 0 ? <DeedButton deed={{ ...settingsDeed(inUse, former.base, 'Voltar aos valores de antes'), undo: undefined }} variant="outline" /> : null}
          {conflict ? <Button variant="outline" onClick={() => setDraft({ base: inUse, next: { ...inUse, ...Object.fromEntries(changes.map((key) => [key, next[key]!])) } })}>Revisar com valores atuais</Button> : null}
          {changes.length > 0 ? <Button variant="ghost" onClick={() => setDraft(null)}>Descartar</Button> : null}
          <Button
            disabled={changes.length === 0 || conflict}
            onClick={async () => {
              const reply = await perform(settingsDeed(base, next));
              if (reply?.ok) {
                setFormer({ base, next });
                setWritten(next);
                setDraft(null);
              }
            }}
          >
            Aplicar{changes.length > 0 ? ` ${changes.length}` : ''}
          </Button>
        </div>
      )}
    >
      <div ref={body} className="grid gap-4">
        <section aria-label="Situações prontas" className="grid gap-3 md:grid-cols-3">
          {profiles.map((profile) => {
            const Icon = icons[profile.key];
            const after = apply(profile, nginx.defaults, next);
            const count = changesOf(inUse, after).length;
            const on = picked?.key === profile.key;
            return (
              <button key={profile.key} type="button" aria-pressed={on} onClick={() => write(after)} className={cn('grid cursor-pointer content-start gap-1 rounded-xl border bg-card p-3 text-left hover:border-ring', on && 'border-ring ring-1 ring-ring')}>
                <span className="flex items-center gap-2 text-sm font-medium"><Icon aria-hidden="true" className="size-4" />{profile.name}{current?.key === profile.key ? <span className="ml-auto rounded bg-good/15 px-1.5 text-xs text-good">em uso</span> : null}</span>
                <span className="text-xs text-muted-foreground">{profile.when} {profile.does}</span>
                <span className="text-xs">{count === 0 ? 'Não muda nada' : `Muda ${many(count, 'valor', 'valores')}: páginas ${inUse['general.pages']} → ${after['general.pages']}, visitantes ${whole(Number(inUse['general.server']))} → ${whole(Number(after['general.server']))}`}</span>
              </button>
            );
          })}
        </section>
        <Panel title="Caminho de um pedido" note={`${many(total, 'pedido', 'pedidos')} em 15 min`} help="Cada pedido passa por estas 5 partes, nesta ordem. A faixa afina onde pedidos são barrados. Clique em uma parte para ver os valores dela.">
          <div className="h-36"><Funnel label="Partes por onde um pedido passa" total={total} chosen={shown.key} onChoose={setStep} steps={stages.map(({ key, name, does }) => ({
            key, name, does, lost: lost[key] ?? 0, words: key === 'servico' ? ['falhou', 'falharam'] : ['barrado', 'barrados'],
          }))} /></div>
        </Panel>
        <section aria-label={`Valores: ${shown.name}`} className="grid gap-2">
          <h3 className="text-sm font-medium">{shown.name} <span className="font-normal text-muted-foreground">· {shown.does}</span></h3>
          <ul className="grid gap-3 2xl:grid-cols-2">{shown.fields.map((key) => <Setting key={key} name={key} inUse={inUse} next={next} nginx={nginx} onChange={(value) => write({ [key]: value })} />)}</ul>
        </section>
      </div>
    </Config>
  );
}

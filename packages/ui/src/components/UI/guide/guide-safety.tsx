'use client';

import { useUiSay } from '../../../ui-locale';

import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle, Ban, ShieldAlert } from 'lucide-react';

const tones = {
  danger: 'border-danger/35 bg-danger/5 text-danger',
  warning: 'border-warning/35 bg-warning/5 text-warning',
  info: 'border-info/35 bg-info/5 text-info',
};

type Tone = keyof typeof tones;

function Column({ title, items, tone, icon: Icon }: {
  title: string; items: string[]; tone: Tone;
  icon: typeof Ban;
}) {
  if (!items.length) return null;
  return <section className={`min-w-0 rounded-xl border p-3 ${tones[tone]}`} aria-label={`${title}: ${items.length}`}>
    <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4" aria-hidden />{title}<span className="ml-auto rounded-full border border-current px-2 font-mono text-[11px]">{items.length}</span></h3>
    <ul className="mt-2 space-y-1 text-sm leading-snug text-foreground/90">
      {items.map((item) => <li key={item} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-current" aria-hidden />{item}</li>)}
    </ul>
  </section>;
}

type RiskKind = 'ratio' | 'clock' | 'high' | 'range' | 'site' | 'stop' | 'compete' | 'feel' | 'note';

function riskKind(text: string): RiskKind {
  if (/\d+\s*:\s*\d+/u.test(text)) return 'ratio';
  if (/\d+\s*[–-]\s*\d+\s*semanas/iu.test(text)) return 'clock';
  if (/>\s*\d+/u.test(text) && /mg/iu.test(text)) return 'high';
  if (/\d+\s*[–-]\s*\d+\s*mg/iu.test(text)) return 'range';
  if (/eritema|prurido|equimose|s[ií]tio/iu.test(text)) return 'site';
  if (/wilson|contraindic|gestante|lactante/iu.test(text)) return 'stop';
  if (/atcun|compete|albumina/iu.test(text)) return 'compete';
  if (/n[aá]usea|cefaleia|v[oô]mito|diarreia/iu.test(text)) return 'feel';
  return 'note';
}

/** A short handle taken from the published sentence. The open face still shows the whole sentence. */
function riskChip(text: string): string {
  const ratio = text.match(/(\d+)\s*:\s*(\d+)/u);
  if (ratio) return `${ratio[1]}:${ratio[2]}`;
  const weeks = text.match(/(\d+)\s*[–-]\s*(\d+)\s*semanas/iu);
  if (weeks) return `${weeks[1]}–${weeks[2]} sem`;
  const mg = text.match(/(?:>\s*)?\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*mg(?:\/dia)?/iu);
  if (mg) return mg[0].replace(/\s+/gu, ' ').trim();
  const skin = text.match(/eritema|prurido|equimose/iu);
  if (skin) return skin[0].toLocaleLowerCase('pt-BR');
  const token = text.match(/ATCUN|Wilson|GHK-Cu|gesta\w+|hepát\w+|AHK|ceruloplasmina/iu);
  if (token) return token[0];
  return text.split(/[—.?]/u)[0]?.trim().split(/\s+/u).slice(0, 3).join(' ') || text;
}

function RiskArt({ text }: { text: string }) {
  const kind = riskKind(text);
  const pair = text.match(/(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)/u);
  const ratio = text.match(/(\d+)\s*:\s*(\d+)/u);
  const above = text.match(/>\s*(\d+(?:[.,]\d+)?)/u);
  return <svg viewBox="0 0 160 52" className="h-14 w-full" aria-hidden>
    {kind === 'range' && pair ? <>
      <line x1="12" y1="28" x2="148" y2="28" stroke="currentColor" strokeOpacity="0.35" />
      <rect x="36" y="20" width="72" height="16" rx="8" fill="currentColor" fillOpacity="0.85" />
      <text x="36" y="46" fill="currentColor" fontSize="11" fontFamily="ui-monospace, monospace">{pair[1]}</text>
      <text x="92" y="46" fill="currentColor" fontSize="11" fontFamily="ui-monospace, monospace">{pair[2]} mg</text>
    </> : null}
    {kind === 'high' && above ? <>
      <line x1="12" y1="32" x2="148" y2="32" stroke="currentColor" strokeOpacity="0.35" />
      <path d="M108 14v28" stroke="currentColor" strokeWidth="2" />
      <path d="M100 22h16" stroke="currentColor" strokeWidth="2" />
      <text x="96" y="48" fill="currentColor" fontSize="11" fontFamily="ui-monospace, monospace">{`>${above[1]} mg`}</text>
    </> : null}
    {kind === 'site' ? ['eritema', 'prurido', 'equimose'].filter((mark) => text.toLocaleLowerCase('pt-BR').includes(mark)).map((mark, dot, marks) => {
      const x = marks.length === 1 ? 80 : 28 + dot * (104 / (marks.length - 1));
      return <g key={mark}>
        <circle cx={x} cy="16" r="5" fill="currentColor" fillOpacity={1 - dot * 0.28} />
        <text x={x} y="40" textAnchor="middle" fill="currentColor" fontSize="10">{mark}</text>
      </g>;
    }) : null}
    {kind === 'clock' && pair ? <>
      <circle cx="28" cy="26" r="14" fill="none" stroke="currentColor" />
      <path d="M28 26V16M28 26l8 4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <text x="52" y="32" fill="currentColor" fontSize="16" fontFamily="ui-monospace, monospace">{`${pair[1]}–${pair[2]}`}</text>
    </> : null}
    {kind === 'ratio' && ratio ? <>
      {Array.from({ length: Number(ratio[1]) }, (_, dot) => <rect key={dot} x={8 + (dot % 8) * 12} y={dot < 8 ? 8 : 24} width="8" height="8" rx="1.5" fill="currentColor" />)}
      <rect x="132" y="14" width="16" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <text x="118" y="48" fill="currentColor" fontSize="11" fontFamily="ui-monospace, monospace">{`${ratio[1]}:${ratio[2]}`}</text>
    </> : null}
    {kind === 'stop' ? <>
      <circle cx="28" cy="26" r="14" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M18 36 38 16" stroke="currentColor" strokeWidth="1.5" />
    </> : null}
    {kind === 'compete' ? <>
      <circle cx="58" cy="26" r="16" fill="currentColor" fillOpacity="0.25" stroke="currentColor" />
      <circle cx="86" cy="26" r="16" fill="none" stroke="currentColor" />
    </> : null}
    {kind === 'feel' ? <>
      <path d="M16 34c12-16 20-16 32 0s20 16 32 0 20-16 32 0 20 16 32 0" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </> : null}
    {kind === 'note' ? <path d="M80 8 96 40H64Z" fill="none" stroke="currentColor" /> : null}
  </svg>;
}

function StopArt({ text }: { text: string }) {
  return <svg viewBox="0 0 160 52" className="h-14 w-full" aria-hidden>
    <circle cx="22" cy="26" r="14" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M12 36 32 16" stroke="currentColor" strokeWidth="1.5" />
    <text x="46" y="32" fill="currentColor" fontSize="16" fontFamily="ui-monospace, monospace">{riskChip(text)}</text>
  </svg>;
}

/** Long sentences: one published sentence at a time, every sentence still one press away. */
function FaceDeck({ title, items, tone, icon: Icon, testId, previous, next, art }: {
  title: string; items: string[]; tone: Tone; icon: typeof Ban; testId: string;
  previous: string; next: string; art: (text: string) => ReactNode;
}) {
  const uid = useId();
  const [picked, setPicked] = useState(0);
  const index = Math.min(picked, items.length - 1);
  const text = items[index] ?? '';
  const step = 'inline-flex size-9 items-center justify-center rounded-lg border border-current text-base';
  return <section className={`min-w-0 rounded-xl border p-3 ${tones[tone]}`} aria-label={`${title}: ${items.length}`} data-testid={testId}>
    <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4" aria-hidden />{title}<span className="ml-auto rounded-full border border-current px-2 font-mono text-[11px]">{items.length}</span></h3>
    <div role="tablist" aria-label={title} className="mt-3 flex flex-wrap gap-1">
      {items.map((item, itemIndex) => <button
        key={item}
        type="button"
        role="tab"
        id={`${uid}-tab-${itemIndex}`}
        aria-selected={itemIndex === index}
        aria-controls={`${uid}-face`}
        aria-label={item}
        className="min-h-12 rounded-lg border border-current/30 px-2 py-1 text-left text-[11px] leading-tight text-foreground aria-selected:border-current aria-selected:bg-current/10"
        onClick={() => setPicked(itemIndex)}
      >
        <span className="font-mono text-[10px] text-current">{itemIndex + 1}</span>
        <span className="mt-0.5 block font-medium">{riskChip(item)}</span>
      </button>)}
    </div>
    <div role="tabpanel" id={`${uid}-face`} aria-labelledby={`${uid}-tab-${index}`} className="mt-3 rounded-xl border border-current/20 bg-background/40 p-3">
      {art(text)}
      <p className="mt-2 text-sm leading-snug text-foreground">{text}</p>
    </div>
    <div className="mt-2 flex items-center justify-between gap-2">
      <button type="button" className={step} aria-label={previous} onClick={() => setPicked((current) => (current + items.length - 1) % items.length)}>−</button>
      <p className="font-mono text-xs text-foreground">{index + 1}/{items.length}</p>
      <button type="button" className={step} aria-label={next} onClick={() => setPicked((current) => (current + 1) % items.length)}>+</button>
    </div>
  </section>;
}

function Risks({ items }: { items: string[] }) {
  const say = useUiSay();
  if (!items.length) return null;
  if (items.some((item) => item.length > 72)) {
    return <FaceDeck title={say("Riscos descritos")} items={items} tone="warning" icon={AlertTriangle} testId="risk-deck" previous={say("Risco anterior")} next={say("Risco seguinte")} art={(text) => <RiskArt text={text} />} />;
  }
  return <Column title={say("Riscos descritos")} items={items} tone="warning" icon={AlertTriangle} />;
}

/**
 * Safety lists side by side: contraindications first, then risks, then interactions. Items repeated
 * across lists are shown once, in the strictest list.
 */
export function SafetyBoard({ contraindications, risks, interactions }: { contraindications: string[]; risks: string[]; interactions: string[] }) {
  const say = useUiSay();
  const seen = new Set<string>();
  const keep = (list: string[]) => list.filter((item) => {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const lists = { contraindications: keep(contraindications), risks: keep(risks), interactions: keep(interactions) };
  if (!lists.contraindications.length && !lists.risks.length && !lists.interactions.length) return null;
  return <div className="guide-fill-3 items-start" data-testid="safety-board">
    {lists.contraindications.some((item) => item.length > 72)
      ? <FaceDeck title={say("Não usar quando")} items={lists.contraindications} tone="danger" icon={Ban} testId="stop-deck" previous={say("Condição anterior")} next={say("Condição seguinte")} art={(text) => <StopArt text={text} />} />
      : <Column title={say("Não usar quando")} items={lists.contraindications} tone="danger" icon={Ban} />}
    <Risks items={lists.risks} />
    <Column title={say("Não combinar sem orientação")} items={lists.interactions} tone="info" icon={ShieldAlert} />
  </div>;
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { DiscardDate, publishedSentences } from '@x-nurse/ui/guide';
import { useSiteLocale, useSiteSay } from './site-locale-provider';
import { siteLower } from '../lib/site-say';

type Face = 'sealed' | 'mixed';

type HandlingProps = {
  caption: string;
  aside: string;
  sealed: string;
  mixed: string;
  temperature: string;
  note: string;
  minDays: number | null;
  maxDays: number | null;
  why: string;
};

const button = 'min-h-11 rounded-xl border px-3 text-sm font-medium';

function tone(on: boolean): string {
  const paint = on ? 'border-accent bg-accent/10' : 'border-border text-muted';
  return `${button} ${paint}`;
}

/** A sealed line splits into the duration and whatever the record says after it. */
function sealedParts(text: string): { clock: string; condition: string } {
  const trimmed = text.trim();
  const glued = /^(.+?)\s+a\s+(-?\d.*)$/u.exec(trimmed);
  if (glued) return { clock: glued[1] ?? trimmed, condition: glued[2] ?? '' };
  const lead = /^(\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*(?:dias?|meses|semanas?|anos?|horas?|hours?))\b\s*(.*)$/iu.exec(trimmed);
  if (lead && (lead[2] ?? '').length > 0) return { clock: lead[1] ?? trimmed, condition: lead[2] ?? '' };
  return { clock: trimmed, condition: '' };
}

/** Only a short duration is set in the clock size. A whole sentence stays body type. */
function clockClass(text: string): string {
  const short = text.trim().length <= 16 && /\d/u.test(text);
  return short ? 'font-mono text-2xl' : 'text-sm leading-snug';
}

/** A token already written in the sentence, used as the cell's figure. */
function noteLead(text: string, locale: 'en' | 'pt'): string {
  const ratio = text.match(/(\d+)\s*:\s*(\d+)/u);
  if (ratio) return `${ratio[1]}:${ratio[2]}`;
  const measure = text.match(/\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*(?:mg|mcg|%|semanas?|dias?|meses)/iu);
  if (measure) return measure[0].replace(/\s+/gu, ' ').trim();
  const when = text.match(/noite|manhã|jejum/iu);
  if (when) return siteLower(locale, when[0]);
  return '';
}

function noteHandle(text: string, locale: 'en' | 'pt'): string {
  return noteLead(text, locale) || text.split(/\s+/u).slice(0, 2).join(' ');
}

function NoteList({ notes, className }: { notes: string[]; className?: string }) {
  const say = useSiteSay();
  const locale = useSiteLocale();

  const [picked, setPicked] = useState(0);
  if (!notes.length) return null;
  const index = Math.min(picked, notes.length - 1);
  const note = notes[index] ?? '';
  const lead = noteLead(note, locale);
  if (notes.length === 1) {
    return (
      <div className={className ?? ''}>
        <div className="rounded-xl border border-border bg-background/40 p-3">
          {lead ? <p className="font-mono text-sm">{lead}</p> : null}
          <p className={`text-sm leading-snug text-muted ${lead ? 'mt-1' : ''}`}>{note}</p>
        </div>
      </div>
    );
  }
  return (
    <div className={className ?? ''}>
      <div role="tablist" aria-label={say('Notas do registro')} className="flex flex-wrap gap-1">
        {notes.map((item, itemIndex) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={itemIndex === index}
            aria-label={item}
            onClick={() => setPicked(itemIndex)}
            className="min-h-9 rounded-lg border border-border px-2 text-left text-[11px] aria-selected:border-accent aria-selected:bg-accent/10"
          >
            <span className="font-mono text-[10px] text-muted">{itemIndex + 1}</span>
            <span className="ml-1 font-medium">{noteHandle(item, locale)}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-2 rounded-xl border border-border bg-background/40 p-3">
        {lead ? <p className="font-mono text-sm">{lead}</p> : null}
        <p className={`text-sm leading-snug text-muted ${lead ? 'mt-1' : ''}`}>{note}</p>
      </div>
    </div>
  );
}

/** One vial. Sealed shows its clock. Mixed shows the after-mix clock, light, and discard. */
export function HandlingStates({
  caption, aside, sealed, mixed, temperature, note, minDays, maxDays, why,
}: HandlingProps) {
  const say = useSiteSay();

  const hasSealed = sealed.length > 0;
  const hasMixed = Boolean(mixed || temperature || note || maxDays);
  const root = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Face>(hasSealed ? 'sealed' : 'mixed');
  const face: Face = picked === 'mixed' && hasMixed ? 'mixed' : 'sealed';
  const sealedFace = sealedParts(sealed);
  const notes = [...publishedSentences(caption), ...publishedSentences(aside)];

  useEffect(() => {
    if (window.location.hash !== '#armazenamento') return;
    root.current?.scrollIntoView({ block: 'start' });
  }, []);

  if (!hasSealed && !hasMixed && !caption && !aside) {
    return (
      <p className="text-sm leading-relaxed">
        {say('O registro não traz um aviso específico além do aviso geral.')}
      </p>
    );
  }

  return (
    <div
      id={hasSealed || hasMixed ? 'armazenamento' : undefined}
      ref={root}
      className="scroll-mt-40 space-y-3"
    >
      {hasSealed || hasMixed ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={say('Estado do frasco')}>
          {hasSealed ? (
            <button
              type="button"
              aria-pressed={face === 'sealed'}
              className={tone(face === 'sealed')}
              onClick={() => setPicked('sealed')}
            >
              {say('Lacrado')}
            </button>
          ) : null}
          {hasMixed ? (
            <button
              type="button"
              aria-pressed={face === 'mixed'}
              className={tone(face === 'mixed')}
              onClick={() => setPicked('mixed')}
            >
              {say('Reconstituído')}
            </button>
          ) : null}
        </div>
      ) : null}
      {hasSealed || hasMixed ? (
        <div className="rounded-xl border border-border bg-card/40 p-4">
          {face === 'sealed' ? (
            <div>
              <p className={clockClass(sealedFace.clock)}>{sealedFace.clock}</p>
              {sealedFace.condition ? (
                <p className="mt-2 text-sm leading-snug text-muted">{sealedFace.condition}</p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {mixed ? <p className={clockClass(mixed)}>{mixed}</p> : null}
              {temperature ? <p className="text-sm">{temperature}</p> : null}
              {note ? <p className="text-sm leading-relaxed">{note}</p> : null}
              {maxDays && why ? (
                <p className="text-sm leading-relaxed text-muted">
                  <strong className="text-foreground">{say('Por que este prazo.')} </strong>
                  {why}
                </p>
              ) : null}
              {maxDays ? (
                <DiscardDate minDays={minDays ?? maxDays} maxDays={maxDays} />
              ) : null}
            </div>
          )}
          <NoteList notes={notes} className="mt-4" />
        </div>
      ) : <NoteList notes={notes} />}
    </div>
  );
}

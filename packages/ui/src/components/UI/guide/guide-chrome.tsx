'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check, ChevronLeft, ChevronRight, Copy, Link2, List, Printer, Send, Share2,
} from 'lucide-react';
import { useUiSay } from '../../../ui-locale';

export type GuideLink = { id: string; label: string };

const modeKey = 'guide-mode';
export type GuideMode = 'essencial' | 'profissional';

/**
 * Essencial shows each widget's plain reading; Profissional also reveals the detail marked
 * with `data-pro`. The choice lives in this browser only.
 */
export function GuideModeSwitch() {
  const say = useUiSay();
  const [mode, setMode] = useState<GuideMode>('essencial');
  useEffect(() => {
    const saved = window.localStorage.getItem(modeKey);
    if (saved === 'profissional' || saved === 'essencial') setMode(saved);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.guideMode = mode;
    return () => { delete document.documentElement.dataset.guideMode; };
  }, [mode]);
  const choose = (next: GuideMode) => {
    setMode(next);
    window.localStorage.setItem(modeKey, next);
  };
  return <div role="radiogroup" aria-label={say('Nível de detalhe')} className="flex shrink-0 rounded-xl border border-border bg-card/70 p-0.5 text-[11px] font-medium">
    {(['essencial', 'profissional'] as const).map((value) => <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => choose(value)}
      className="rounded-[10px] px-2.5 py-1.5 capitalize text-muted transition aria-checked:bg-primary aria-checked:text-primary-foreground">{value === 'essencial' ? say('Essencial') : say('Profissional')}</button>)}
  </div>;
}

/**
 * One contextual index for the sections that exist (009/FR-002): sticky under the header,
 * follows the reader and shows reading progress. Wide screens page the chips with arrows
 * (no scrollbar); narrow screens get a section pill that opens a sheet with every section.
 */
export function GuideNav({ links }: { links: GuideLink[] }) {
  const say = useUiSay();
  const [active, setActive] = useState(links[0]?.id ?? '');
  const [progress, setProgress] = useState(0);
  const [read, setRead] = useState<Set<string>>(() => new Set());
  const [edges, setEdges] = useState({ start: false, end: false });
  const [sheet, setSheet] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(68);
  useEffect(() => {
    // Sticks right under the site header, whose height changes with the viewport.
    const header = document.querySelector('header[data-design="public-shell"]');
    if (!header) return undefined;
    const nav = strip.current?.closest<HTMLElement>('[data-testid="guide-nav"]');
    const measure = () => {
      const height = Math.round(header.getBoundingClientRect().height);
      setTop(height);
      // Anchored sections land below both sticky bars.
      document.documentElement.style.scrollPaddingTop = `${height + (nav?.offsetHeight ?? 64) + 16}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    if (nav) observer.observe(nav);
    return () => { observer.disconnect(); document.documentElement.style.scrollPaddingTop = ''; };
  }, []);
  const syncEdges = () => {
    const box = strip.current;
    if (!box) return;
    setEdges({ start: box.scrollLeft > 4, end: box.scrollLeft + box.clientWidth < box.scrollWidth - 4 });
  };
  useEffect(() => {
    const box = strip.current;
    const link = box?.querySelector<HTMLElement>('[aria-current="location"]');
    if (box && link) box.scrollTo({ left: link.offsetLeft - box.clientWidth / 2 + link.clientWidth / 2, behavior: 'smooth' });
    setRead((before) => {
      const index = links.findIndex((link) => link.id === active);
      return new Set([...before, ...links.slice(0, index).map((item) => item.id)]);
    });
  }, [active, links]);
  useEffect(() => {
    syncEdges();
    window.addEventListener('resize', syncEdges);
    return () => window.removeEventListener('resize', syncEdges);
  }, []);
  useEffect(() => {
    const sections = links.map((link) => document.getElementById(link.id)).filter((node): node is HTMLElement => !!node);
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: '-25% 0px -65% 0px' });
    sections.forEach((section) => observer.observe(section));
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { observer.disconnect(); window.removeEventListener('scroll', onScroll); };
  }, [links]);
  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setSheet(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);
  if (!links.length) return null;
  const page = (direction: 1 | -1) => strip.current?.scrollBy({ left: direction * strip.current.clientWidth * 0.7, behavior: 'smooth' });
  const index = Math.max(0, links.findIndex((link) => link.id === active));
  const current = links[index] ?? links[0];
  const go = (id: string) => {
    setSheet(false);
    setActive(id);
    const next = `#${id}`;
    if (window.location.hash !== next) {
      window.location.hash = next;
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const arrow = 'grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted transition hover:text-foreground disabled:opacity-30';
  return <div style={{ top }} className="guide-nav sticky z-30 -mx-1 mt-6 rounded-2xl border border-border bg-background/90 px-1 shadow-[0_10px_30px_-20px_#000] backdrop-blur-xl print:hidden" data-testid="guide-nav">
    <nav aria-label={say("Nesta ficha")}>
    <div className="hidden items-center gap-1.5 p-2 md:flex">
      <button type="button" className={arrow} aria-label={say("Seções anteriores")} disabled={!edges.start} onClick={() => page(-1)}><ChevronLeft className="size-4" aria-hidden /></button>
      <div className="relative min-w-0 flex-1">
        <div ref={strip} onScroll={syncEdges} className="guide-section-index flex gap-1 overflow-x-auto whitespace-nowrap text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {links.map(({ id, label }) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-transparent px-3 py-1.5 font-medium text-muted transition hover:border-accent/30 hover:bg-accent/5 hover:text-foreground aria-[current=location]:border-accent/40 aria-[current=location]:bg-accent/10 aria-[current=location]:text-foreground">{read.has(id) ? <Check className="size-3 text-accent" aria-hidden /> : null}{label}</a>)}
        </div>
        <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-background to-transparent transition-opacity ${edges.start ? 'opacity-100' : 'opacity-0'}`} />
        <span aria-hidden className={`pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent transition-opacity ${edges.end ? 'opacity-100' : 'opacity-0'}`} />
      </div>
      <button type="button" className={arrow} aria-label={say("Próximas seções")} disabled={!edges.end} onClick={() => page(1)}><ChevronRight className="size-4" aria-hidden /></button>
      <GuideModeSwitch />
    </div>
    <div className="flex items-center gap-2 p-2 md:hidden">
      <button type="button" className={arrow} aria-label={say("Seção anterior")} disabled={index === 0} onClick={() => go(links[index - 1]!.id)}><ChevronLeft className="size-4" aria-hidden /></button>
      <button type="button" aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(true)} className="flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 text-left text-sm">
        <span className="min-w-0 truncate font-medium">{current?.label}</span>
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-muted">{index + 1}/{links.length}<List className="size-4" aria-hidden /></span>
      </button>
      <button type="button" className={arrow} aria-label={say("Próxima seção")} disabled={index === links.length - 1} onClick={() => go(links[index + 1]!.id)}><ChevronRight className="size-4" aria-hidden /></button>
    </div>
    </nav>
    <div className="mx-2 mb-1 h-0.5 overflow-hidden rounded-full bg-border" aria-hidden>
      <div className="h-full origin-left rounded-full bg-gradient-to-r from-primary to-accent transition-transform duration-150 motion-reduce:transition-none" style={{ transform: `scaleX(${progress})` }} />
    </div>
    {sheet ? <div className="fixed inset-0 z-50 md:hidden">
      <button type="button" aria-label={say("Fechar seções")} className="absolute inset-0 bg-black/60" onClick={() => setSheet(false)} />
      <div role="dialog" aria-modal="true" aria-label={say("Seções da ficha")} className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-border bg-background p-4 pb-8">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden />
        <div className="mb-3 flex items-center justify-between gap-3"><p className="text-sm font-semibold">{say("Seções ·")} {Math.round(progress * 100)}{say("% lido")}</p><GuideModeSwitch /></div>
        <ol className="grid gap-1.5">
          {links.map(({ id, label }, position) => <li key={id}><button type="button" onClick={() => go(id)} aria-current={active === id ? 'location' : undefined}
            className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-3 text-left text-sm aria-[current=location]:border-accent/50 aria-[current=location]:bg-accent/10">
            <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border font-mono text-[11px] text-muted">{read.has(id) ? <Check className="size-3.5 text-accent" aria-hidden /> : position + 1}</span>{label}</button></li>)}
        </ol>
      </div>
    </div> : null}
  </div>;
}

/** Share this public page or print it. Nothing about the reader is sent anywhere. */
export function ShareBar({ title, dock = false }: { title: string; dock?: boolean }) {
  const say = useUiSay();
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { setUrl(window.location.href.split('#')[0]); }, []);
  const text = `${title} — ${say('guia informativo')}`;
  const action = 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card/70 px-3 text-xs font-medium text-foreground transition hover:border-accent';
  const actions = (
    <>
      <a className={action} href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer">{say("WhatsApp")}</a>
      <a className={action} href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Send className="size-3.5" aria-hidden />{say("Telegram")}</a>
      <button type="button" className={action} onClick={async () => {
        try {
          await navigator.clipboard.writeText(url || window.location.href);
          setMessage(say('Link da ficha copiado.'));
        } catch { setMessage(say('Não foi possível copiar. Copie o endereço do navegador.')); }
      }}>{message === say('Link da ficha copiado.') ? <Check className="size-3.5" aria-hidden /> : <Link2 className="size-3.5" aria-hidden />}{say('Copiar link')}</button>
      <button type="button" className={action} onClick={() => window.print()}><Printer className="size-3.5" aria-hidden />{say('Imprimir ou PDF')}</button>
      {message ? <p role="status" className="text-xs text-accent">{message}</p> : null}
    </>
  );
  if (!dock) {
    return <div className="flex flex-wrap items-center gap-2 print:hidden" role="group" aria-label={say('Compartilhar esta ficha')}>
      <span className="mr-1 inline-flex items-center gap-1.5 text-xs text-muted"><Share2 className="size-3.5" aria-hidden />{say('Compartilhar')}</span>
      {actions}
    </div>;
  }
  return <div className="fixed bottom-4 right-3 z-40 print:hidden md:bottom-auto md:top-28">
    {open ? <div className="absolute bottom-12 right-0 flex w-44 flex-col gap-1.5 rounded-xl border border-border bg-background p-2 shadow-xl md:bottom-auto md:right-12 md:top-0" role="group" aria-label={say('Compartilhar esta ficha')}>{actions}</div> : null}
    <button type="button" className="grid size-11 place-items-center rounded-full border border-border bg-card text-foreground shadow-lg" aria-expanded={open} aria-label={open ? say('Fechar compartilhar') : say('Compartilhar esta ficha')} onClick={() => setOpen(!open)}>
      <Share2 className="size-4" aria-hidden />
    </button>
  </div>;
}

/** Copies one stored value. The label stays on the button; the status appears only after the click. */
export function CopyValue({ value, label }: { value: string; label: string }) {
  const say = useUiSay();
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const status = state === 'done' ? say('Copiado') : state === 'failed' ? say('Selecione e copie') : say('Copiar');
  return <button type="button" aria-label={`${status} ${label}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); setState('done'); } catch { setState('failed'); }
  }} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-1.5 text-[11px] text-muted hover:text-accent">
    {state === 'done' ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    <span className={state === 'idle' ? 'sr-only' : undefined} aria-live="polite">{status}</span>
  </button>;
}

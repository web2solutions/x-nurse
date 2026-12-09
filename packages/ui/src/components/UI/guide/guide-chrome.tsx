'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2, Printer, Send, Share2 } from 'lucide-react';

export type GuideLink = { id: string; label: string };

/**
 * One contextual index for the sections that exist (009/FR-002): sticky under the header,
 * follows the reader and shows reading progress. Narrow screens get a labeled section chooser
 * instead of a horizontal scrolling strip.
 */
export function GuideNav({ links }: { links: GuideLink[] }) {
  const [active, setActive] = useState(links[0]?.id ?? '');
  const [progress, setProgress] = useState(0);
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
  useEffect(() => {
    const box = strip.current;
    const link = box?.querySelector<HTMLElement>('[aria-current="location"]');
    if (box && link) box.scrollTo({ left: link.offsetLeft - box.clientWidth / 2 + link.clientWidth / 2, behavior: 'smooth' });
  }, [active]);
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
  if (!links.length) return null;
  return <div style={{ top }} className="guide-nav sticky z-30 -mx-1 mt-6 rounded-2xl border border-border bg-background/90 px-1 shadow-[0_10px_30px_-20px_#000] backdrop-blur-xl print:hidden" data-testid="guide-nav">
    <nav aria-label="Nesta ficha">
    <div ref={strip} className="guide-section-index relative hidden gap-1 overflow-x-auto whitespace-nowrap p-2 text-xs [scrollbar-width:thin] md:flex">
      {links.map(({ id, label }) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}
        className="inline-flex min-h-9 shrink-0 items-center rounded-xl border border-transparent px-3 py-1.5 font-medium text-muted transition hover:border-accent/30 hover:bg-accent/5 hover:text-foreground aria-[current=location]:border-accent/40 aria-[current=location]:bg-accent/10 aria-[current=location]:text-foreground">{label}</a>)}
    </div>
    <div className="flex items-center gap-3 p-2 md:hidden">
      <label htmlFor="guide-section-chooser" className="shrink-0 text-xs font-medium text-muted">Ir para</label>
      <select id="guide-section-chooser" value={active} onChange={(event) => {
        setActive(event.target.value);
        document.getElementById(event.target.value)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }} className="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 text-sm">
        {links.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
    </nav>
    <div className="mx-2 mb-1 h-0.5 overflow-hidden rounded-full bg-border" aria-hidden>
      <div className="h-full origin-left rounded-full bg-gradient-to-r from-primary to-accent transition-transform duration-150 motion-reduce:transition-none" style={{ transform: `scaleX(${progress})` }} />
    </div>
  </div>;
}

/** Share this public page or print it. Nothing about the reader is sent anywhere. */
export function ShareBar({ title }: { title: string }) {
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { setUrl(window.location.href.split('#')[0]); }, []);
  const text = `${title} — guia informativo`;
  const action = 'inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card/70 px-3 text-xs font-medium text-foreground transition hover:border-accent';
  return <div className="flex flex-wrap items-center gap-2 print:hidden" role="group" aria-label="Compartilhar esta ficha">
    <span className="mr-1 inline-flex items-center gap-1.5 text-xs text-muted"><Share2 className="size-3.5" aria-hidden />Compartilhar</span>
    <a className={action} href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
    <a className={action} href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Send className="size-3.5" aria-hidden />Telegram</a>
    <button type="button" className={action} onClick={async () => {
      try {
        await navigator.clipboard.writeText(url || window.location.href);
        setMessage('Link da ficha copiado.');
      } catch { setMessage('Não foi possível copiar. Copie o endereço do navegador.'); }
    }}>{message.startsWith('Link') ? <Check className="size-3.5" aria-hidden /> : <Link2 className="size-3.5" aria-hidden />}Copiar link</button>
    <button type="button" className={action} onClick={() => window.print()}><Printer className="size-3.5" aria-hidden />Imprimir ou PDF</button>
    {message ? <p role="status" className="w-full text-xs text-accent">{message}</p> : null}
  </div>;
}

/** Copies one stored value, with a readable fallback when the clipboard is refused. */
export function CopyValue({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  return <button type="button" aria-label={`Copiar ${label}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); setState('done'); } catch { setState('failed'); }
  }} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] text-muted hover:text-accent">
    {state === 'done' ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    <span aria-live="polite">{state === 'done' ? 'Copiado' : state === 'failed' ? 'Selecione e copie' : 'Copiar'}</span>
  </button>;
}

'use client';

import { useUiSay } from '../../ui-locale';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import PublishedText from '../../published-text';
import { faqTopic, faqTopics } from '../../guide-topics';
import useFocusTrap from './use-focus-trap';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Search, X,
} from 'lucide-react';

const labels: Record<string, string> = {
  objective: "Contexto", dose: "Quantidade descrita", frequency: "Frequência descrita",
  duration: "Duração descrita", route: "Via descrita", level: "Faixa", note: "Observação",
  notes: "Observações", cards: "Resumo", title: "Título", description: "Descrição",
  name: "Nome", value: "Valor", label: "Informação", sourceType: "Tipo de registro",
  step: "Etapa", text: "Descrição", q: "Pergunta", a: "Resposta",
  concentration: "Concentração", ml: "Diluente (mL)", vial: "Apresentação",
  targetMcg: "Quantidade do exemplo (mcg)", units: "Volume na escala U-100",
  dosesPerVial: "Porções do exemplo", benefits: "O que foi descrito", risks: "Limites e riscos",
};

/** Decode structured editorial fields without allowing imported HTML or executable markup. */
export class GuideDocument {
  static value(raw: string): unknown {
    try { return JSON.parse(raw); } catch { return raw; }
  }

  static plain(raw: string): string {
    return PublishedText.plain(raw);
  }

  static steps(raw: string): { title: string; content: string }[] {
    const parsed = GuideDocument.value(raw);
    if (Array.isArray(parsed)) return parsed.map((value, index) => {
      if (value && typeof value === 'object') {
        const text = String(value.text ?? value.description ?? '');
        return { title: String(value.title ?? GuideDocument.stepTitle(text, index)), content: text || JSON.stringify(value) };
      }
      return { title: GuideDocument.stepTitle(String(value), index), content: String(value) };
    });
    return raw.split(/\n\s*\n|\s*→\s*|\n(?=\s*\d+[.)])/u).filter((value) => value.trim()).map((content, index) => ({
      title: GuideDocument.stepTitle(content, index), content,
    }));
  }

  static stepTitle(content: string, index: number): string {
    const first = PublishedText.plain(content).split(/[;:(]/u)[0].replace(/^[\s\d.)-]+/u, '').trim();
    if (!first) return `Etapa ${index + 1}`;
    if (first.length <= 64) return first;
    const boundary = first.lastIndexOf(' ', 61);
    return `${first.slice(0, boundary > 0 ? boundary : 61)}…`;
  }
}

function ContentValue({ value }: { value: unknown }) {
  const say = useUiSay();
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return <ReactMarkdown
    rehypePlugins={[rehypeRaw, rehypeSanitize]}
    allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'br', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'caption', 'sup', 'sub', 'hr']}
    unwrapDisallowed
    components={{ a: ({ children, href }) => href ? <a href={href} rel="noopener noreferrer" target="_blank">{children}</a> : <span>{children}</span> }}
  >{value}</ReactMarkdown>;
  if (typeof value !== 'object') return <span>{String(value)}</span>;
  if (Array.isArray(value)) return <ul className="space-y-3">{value.map((item, index) => <li key={index} className="rounded-xl border border-border/70 bg-background/40 p-4"><ContentValue value={item} /></li>)}</ul>;
  const record = value as Record<string, unknown>;
  if (typeof record.label === 'string' && typeof record.value === 'string') return <div><p className="text-xs text-muted">{record.label}</p><p className="mt-1 font-semibold text-foreground">{record.value}</p></div>;
  return <dl className="space-y-3">{Object.entries(record).map(([key, item]) => <div key={key}>
    <dt className="mb-1 text-xs font-medium text-accent">{say(labels[key] ?? "Detalhe")}</dt><dd><ContentValue value={item} /></dd>
  </div>)}</dl>;
}

export function GuideText({ content, className = '' }: { content: string; className?: string }) {
  return <div className={`guide-copy ${className}`}><ContentValue value={GuideDocument.value(content)} /></div>;
}

/** Full existing content, one owner, a short closed-state label. */
export function GuideDisclosure({ title, content, open = false }: { title: string; content: string; open?: boolean }) {
  return <details className="group rounded-2xl border border-border bg-card/70" open={open || undefined}>
    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold"><span>{title}</span><ChevronDown className="size-4 shrink-0 text-muted transition group-open:rotate-180" aria-hidden /></summary>
    <GuideText content={content} className="border-t border-border px-5 py-5" />
  </details>;
}

/**
 * Published prose as one line per topic. The full text opens in the reading drawer.
 * Every topic stays in the document, so nothing is removed.
 */
export function FullText({ topics, title }: { topics: { title: string; content: string }[]; title: string }) {
  const say = useUiSay();
  const [open, setOpen] = useState<number | null>(null);
  const panelRef = useFocusTrap<HTMLDivElement>(open !== null, () => setOpen(null));
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const cards = useMemo(() => topics.map((topic) => ({
    ...topic, teaser: PublishedText.short(topic.content),
  })), [topics]);
  useEffect(() => {
    if (open === null) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    bodyRef.current?.querySelector(`[data-topic="${open}"]`)?.scrollIntoView({ block: 'start' });
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  if (!cards.length) return null;
  const jump = (index: number) => {
    bodyRef.current?.querySelector(`[data-topic="${index}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  return <div data-testid="full-text">
    <ul className="divide-y divide-border border-y border-border">
      {cards.map((card, index) => <li key={card.title}>
        <button type="button" data-testid="full-text-card" aria-haspopup="dialog" onClick={() => setOpen(index)}
          className="flex w-full items-baseline gap-3 py-1.5 text-left text-sm hover:text-accent">
          <span className="shrink-0 text-[11px] font-semibold uppercase text-muted">{card.title}</span>
          <span className="min-w-0 truncate">{card.teaser}</span>
        </button>
      </li>)}
    </ul>
    <div className={open === null ? 'hidden' : 'fixed inset-0 z-50 flex items-end justify-end md:items-stretch'}>
      <button type="button" tabIndex={-1} aria-label={say("Fechar texto completo")} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(null)} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className="relative flex max-h-[88vh] w-full flex-col rounded-t-2xl border border-border bg-card shadow-2xl outline-none md:max-h-none md:w-[min(680px,92vw)] md:rounded-none md:rounded-l-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-border p-5">
          <div className="min-w-0"><p className="public-kicker">{say("Texto completo")}</p><h3 id={titleId} className="mt-1 text-lg font-semibold">{title}</h3></div>
          <button type="button" aria-label={say("Fechar texto completo")} className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border hover:border-accent" onClick={() => setOpen(null)}><X className="size-4" aria-hidden /></button>
        </header>
        {cards.length > 1 ? <nav aria-label={say("Tópicos")} className="flex flex-wrap gap-2 border-b border-border px-5 py-3">
          {cards.map((card, index) => <button type="button" key={card.title} onClick={() => jump(index)} className="min-h-9 rounded-full border border-border px-3 text-xs hover:border-accent">{card.title}</button>)}
        </nav> : null}
        <div ref={bodyRef} className="min-h-0 flex-1 space-y-8 overflow-y-auto overscroll-contain p-5 [scrollbar-width:thin]">
          {cards.map((card, index) => <section key={card.title} data-topic={index} className="scroll-mt-4">
            <h4 className="mb-2 text-sm font-semibold">{card.title}</h4>
            <GuideText content={card.content} />
          </section>)}
        </div>
      </div>
    </div>
  </div>;
}

/** One selected source step and its full content; all steps remain keyboard reachable. */
export function GuideStepper({ content, label, illustration }: {
  content: string; label: string; illustration?: React.ReactNode;
}) {
  const say = useUiSay();
  const steps = useMemo(() => GuideDocument.steps(content), [content]);
  const [selected, setSelected] = useState(0);
  const id = useId();
  if (!steps.length) return null;
  const current = steps[Math.min(selected, steps.length - 1)];
  return <div className="grid gap-6 lg:grid-cols-[minmax(180px,.7fr)_minmax(0,1fr)]" data-testid="guide-stepper">
    <div className="space-y-2" role="group" aria-label={label}>
      {steps.map((step, index) => <button type="button" key={index} onClick={() => setSelected(index)} aria-pressed={selected === index} aria-controls={id}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-background/40 p-3 text-left text-sm hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/20 font-mono text-xs text-accent">{index < selected ? <Check className="size-3" aria-hidden /> : index + 1}</span><span>{step.title}</span>
      </button>)}
    </div>
    <div id={id} className="min-w-0 rounded-2xl border border-accent/20 bg-accent/5 p-5 sm:p-6">
      {illustration ? <div className="mb-4 flex h-36 items-center justify-center" aria-hidden>{illustration}</div> : null}
      <p className="mb-3 text-xs font-medium uppercase tracking-widest text-accent">{label} · {selected + 1} de {steps.length}</p>
      <div aria-live="polite" aria-atomic="true"><GuideText content={current.content} /></div>
      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-xs disabled:opacity-30" disabled={selected === 0} onClick={() => setSelected((value) => value - 1)}><ArrowLeft className="size-4" aria-hidden />{say("Anterior")}</button>
        <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 text-xs disabled:opacity-30" disabled={selected === steps.length - 1} onClick={() => setSelected((value) => value + 1)}>{say("Próxima")}<ArrowRight className="size-4" aria-hidden /></button>
      </div>
    </div>
  </div>;
}

const FAQ_PREVIEW = 6;

export function GuideQuestions({ content }: { content: string }) {
  const say = useUiSay();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('todos');
  const [showAll, setShowAll] = useState(false);
  const [target, setTarget] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const id = useId();
  useEffect(() => {
    const reveal = () => {
      if (!/^#pergunta-\d+$/u.test(window.location.hash)) return;
      // A linked question may sit past the preview or under another topic: show every one first.
      setQuery('');
      setTopic('todos');
      setShowAll(true);
      setTarget(window.location.hash.slice(1));
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, []);
  useEffect(() => {
    if (!target) return;
    const question = document.getElementById(target);
    if (question instanceof HTMLDetailsElement) {
      question.open = true;
      question.querySelector<HTMLElement>('summary')?.focus();
    }
    setTarget('');
  }, [target, showAll]);
  const parsed = GuideDocument.value(content);
  const questions = Array.isArray(parsed) ? parsed.filter((value) => value && typeof value === 'object' && typeof value.q === 'string' && typeof value.a === 'string') as { q: string; a: string }[] : [];
  if (!questions.length) return <GuideText content={content} />;
  const topics = faqTopics(questions);
  const matches = questions.map((value, index) => ({ ...value, index }))
    .filter((value) => topic === 'todos' || faqTopic(value.q, value.a).id === topic)
    .filter((value) => `${value.q} ${value.a}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  const limited = !showAll && !query && topic === 'todos' && matches.length > FAQ_PREVIEW;
  const visible = limited ? matches.slice(0, FAQ_PREVIEW) : matches;
  const chip = 'min-h-10 rounded-full border border-border px-4 text-xs aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-accent';
  return <div>
    <label htmlFor={id} className="mb-2 block text-sm font-medium">{say("Qual é sua dúvida?")}</label>
    <div className="relative"><Search className="absolute left-4 top-3.5 size-4 text-muted" aria-hidden /><input id={id} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={say("Buscar nas perguntas")} className="min-h-12 w-full rounded-xl border border-border bg-background py-3 pl-11 pr-4 text-sm" /></div>
    {topics.length > 1 ? <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={say("Temas das perguntas")}>
      <button type="button" className={chip} aria-pressed={topic === 'todos'} onClick={() => setTopic('todos')}>{say("Todos (")}{questions.length})</button>
      {topics.map((item) => <button key={item.id} type="button" className={chip} aria-pressed={topic === item.id} onClick={() => setTopic(item.id)}>{say(item.label)} ({item.count})</button>)}
    </div> : null}
    <p className="my-4 text-xs text-muted" role="status">{matches.length} {matches.length === 1 ? say("pergunta") : say("perguntas")}</p>
    <div className="space-y-3">{visible.map((question) => <details key={question.index} id={`pergunta-${question.index + 1}`} className="group scroll-mt-28 rounded-xl border border-border bg-background/40">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 p-4 text-sm font-medium">{question.q}<ChevronDown className="size-4 shrink-0 text-muted group-open:rotate-180" aria-hidden /></summary>
      <div className="border-t border-border p-4"><GuideText content={question.a} /><div className="mt-4 flex flex-wrap gap-4"><a href={`#pergunta-${question.index + 1}`} className="inline-flex min-h-10 items-center gap-2 text-xs text-accent"><BookOpen className="size-3" aria-hidden />{say("Link desta pergunta")}</a><button type="button" className="min-h-10 text-xs text-accent underline underline-offset-4" aria-label={`${say("Copiar link da pergunta")} ${question.index + 1}`} onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#pergunta-${question.index + 1}`);
          setCopyMessage(say('Link copiado.'));
        } catch { setCopyMessage(say('Não foi possível copiar. Use o link da pergunta.')); }
      }}>{say("Copiar link")}</button></div></div>
    </details>)}</div>
    {limited ? <button type="button" className="mt-4 min-h-11 w-full rounded-xl border border-border text-sm text-accent" onClick={() => setShowAll(true)}>{say("Mostrar todas as")} {matches.length} {say("perguntas")}</button> : null}
    {!matches.length ? <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted">{say("Nenhuma pergunta encontrada. Tente outra palavra.")}</p> : null}
    {copyMessage ? <p role="status" className="mt-4 text-xs text-accent">{copyMessage}</p> : null}
  </div>;
}

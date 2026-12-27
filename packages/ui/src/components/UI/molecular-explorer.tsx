'use client';

import { useUiSay } from '../../ui-locale';

import {
  useCallback, useEffect, useId, useMemo, useRef, useState,
} from 'react';
import {
  Atom, Crosshair, Maximize2, Minimize2, Minus, Plus, RotateCcw, Ruler, X,
} from 'lucide-react';
import MolecularStructure from '../../molecular-structure';
import { sequenceTokens } from '../../residues';
import FocusTrap from '../../focus-trap';
import { SequenceBeads } from './guide/sequence-beads';
import type MolecularScene from './molecular-scene';
import type { MolecularDisplay, MolecularSelection } from './molecular-scene';

const elements: Record<string, { name: string; color: string }> = {
  C: { name: "Carbono", color: '#64748b' }, H: { name: "Hidrogênio", color: '#f8fafc' },
  N: { name: "Nitrogênio", color: '#4265f9' }, O: { name: "Oxigênio", color: '#f43f5e' },
  S: { name: "Enxofre", color: '#facc15' }, P: { name: "Fósforo", color: '#fb923c' },
};

const HILL = ['C', 'H', 'N', 'O', 'S', 'P'];

function compositionOf(atoms: readonly { element: string }[]): [string, number][] {
  const counts = new Map<string, number>();
  atoms.forEach((atom) => counts.set(atom.element, (counts.get(atom.element) ?? 0) + 1));
  const rank = (element: string) => {
    const index = HILL.indexOf(element);
    return index === -1 ? HILL.length : index;
  };
  return [...counts.entries()].sort((left, right) => {
    const byHill = rank(left[0]) - rank(right[0]);
    return byHill || right[1] - left[1] || left[0].localeCompare(right[0]);
  });
}

function CompositionChart({ atoms }: { atoms: readonly { element: string }[] }) {
  const say = useUiSay();
  const composition = compositionOf(atoms);
  if (!composition.length) return null;
  const total = composition.reduce((sum, [, count]) => sum + count, 0);
  const summary = composition.map(([element, count]) => `${count} ${say("átomos de")} ${say(elements[element]?.name ?? element)}`).join(', ');
  return <section className="mt-4 border-t border-border pt-4" aria-label={say("O que forma esta molécula")}>
    <div className="flex items-baseline justify-between gap-3">
      <h4 className="text-sm font-medium">{say("Composição")}</h4>
      <p className="font-mono text-xs tabular-nums text-muted">{total} {say("átomos")}</p>
    </div>
    <div className="mt-3 flex h-3 gap-0.5" role="img" aria-label={summary}>
      {composition.map(([element, count], index) => {
        const end = index === composition.length - 1;
        return <div key={element} className={`h-full ${index === 0 ? 'rounded-l-full' : ''} ${end ? 'rounded-r-full' : ''}`} style={{ flex: `${count} 1 0`, background: elements[element]?.color ?? '#c084fc' }} />;
      })}
    </div>
    <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {composition.map(([element, count]) => {
        const name = say(elements[element]?.name ?? element);
        return <li key={element} className="min-w-0 rounded-xl border border-border px-3 py-2" aria-label={`${count} ${say("átomos de")} ${name}`}>
          <p className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: elements[element]?.color ?? '#c084fc' }} aria-hidden />
            <span className="font-mono text-xs text-muted">{element}</span>
            <span className="ml-auto font-mono text-base tabular-nums">{count}</span>
          </p>
          <p className="mt-1 truncate text-[11px] text-muted">{name}</p>
        </li>;
      })}
    </ul>
  </section>;
}

type ExplorerProps = {
  name: string; structure: string; sequence?: string; calculated: boolean; origin?: string;
};

/** A citation has no coordinates of its own. Never render the calculated scene under that label. */
export function MolecularExplorer({ pdbId, ...model }: ExplorerProps & { pdbId?: string }) {
  const say = useUiSay();
  const [citation, setCitation] = useState('');
  if (!model.calculated || !pdbId || !/^[1-9][a-z0-9]{3}$/iu.test(pdbId)) {
    return <MolecularWorkspace {...model} />;
  }
  const referenced = citation === pdbId;
  return <>
    <label className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      {say("Fonte da estrutura")}
      <select className="min-h-10 max-w-full rounded-xl border border-border bg-surface px-3 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        value={referenced ? 'pdb' : 'calculated'}
        onChange={(event) => setCitation(event.target.value === 'pdb' ? pdbId : '')}>
        <option value="calculated">{say("Modelo calculado")}</option>
        <option value="pdb">{say("Registro PDB")} {pdbId}</option>
      </select>
    </label>
    {referenced ? <div data-testid="molecular-explorer" data-render-state="unavailable" className="space-y-4">
      <p role="status" className="text-sm">{say("O guia cita o registro PDB")} {pdbId}{say(", sem coordenadas para exibir em 3D.")}</p>
      {model.sequence ? <SequenceBeads sequence={model.sequence} /> : null}
    </div> : <MolecularWorkspace {...model} />}
  </>;
}

/** One source, camera and selection owner; equivalent native selectors remain usable without WebGL. */
function MolecularWorkspace({ name, structure, sequence, calculated, origin }: ExplorerProps) {
  const say = useUiSay();
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<MolecularScene | null>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<'select' | 'measure'>('select');
  const [selection, setSelection] = useState<MolecularSelection>(null);
  const [measured, setMeasured] = useState<number[]>([]);
  const [style, setStyle] = useState<MolecularDisplay['style']>('both');
  const [hydrogen, setHydrogen] = useState(true);
  const [labels, setLabels] = useState(false);
  const [labelNotice, setLabelNotice] = useState(false);
  const [motion, setMotion] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fps, setFps] = useState(0);
  const [showFps, setShowFps] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [residue, setResidue] = useState<number | null>(null);
  const parsed = useMemo(() => {
    try { return { model: MolecularStructure.read(structure), error: '' }; } catch (error) {
      return { model: null, error: error instanceof Error ? error.message : say("Estrutura indisponível.") };
    }
  }, [structure]);
  const { model } = parsed;
  const choose = useCallback((item: MolecularSelection) => {
    setSelection(item);
    setResidue(null);
    if (mode === 'measure' && item?.kind === 'atom') {
      setMeasured((current) => (current.length === 1 && current[0] !== item.id
        ? [...current, item.id] : [item.id]));
    }
  }, [mode]);
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const display = useMemo(() => ({ style, hydrogen, labels, motion, selection, measured }),
    [style, hydrogen, labels, motion, selection, measured]);
  const displayRef = useRef(display);
  displayRef.current = display;

  useEffect(() => {
    setSelection(null);
    setMeasured([]);
    setResidue(null);
  }, [model]);

  useEffect(() => {
    if (!host.current || !model) return undefined;
    let active = true;
    const target = host.current;
    const onError = () => {
      setStatus('error');
      setMotion(false);
      setShowFps(false);
      setFps(0);
    };
    target.addEventListener('molecular-render-error', onError);
    setStatus('loading');
    import('./molecular-scene').then(({ default: Scene }) => {
      if (!active) return;
      try {
        controller.current = new Scene(target, model, displayRef.current,
          (item) => chooseRef.current(item), setFps);
        setStatus('ready');
      } catch { onError(); }
    }).catch(() => { if (active) onError(); });
    return () => {
      active = false;
      target.removeEventListener('molecular-render-error', onError);
      controller.current?.dispose();
      controller.current = null;
    };
  }, [model, retry]);

  useEffect(() => { controller.current?.update(display); }, [display]);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => { if (query.matches) setMotion(false); };
    query.addEventListener('change', changed);
    return () => query.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    if (!expanded) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setExpanded(false); expandButton.current?.focus(); }
      if (event.key === "Tab" && root.current) {
        const items = Array.from(root.current.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),input:not(:disabled),summary,a[href],[tabindex="0"]'))
          .filter((item) => item.getClientRects().length > 0);
        const first = items[0]; const last = items[items.length - 1];
        const active = document.activeElement;
        const place = !root.current.contains(active) ? 'outside' : active === first ? 'first' : active === last ? 'last' : 'inside';
        const destination = FocusTrap.tabDestination(place, event.shiftKey);
        if (destination) { event.preventDefault(); (destination === 'first' ? first : last)?.focus(); }
      }
    };
    root.current?.querySelector<HTMLElement>('button')?.focus();
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', key); };
  }, [expanded]);

  if (!model) {
    return <div data-testid="molecular-explorer" data-render-state="invalid" className="space-y-4">
      <p role="status" className="text-sm text-muted">{say("Não foi possível ler a estrutura 3D de")} {name}.</p>
      {sequence ? <SequenceBeads sequence={sequence} /> : null}
      <details className="text-sm text-muted">
        <summary className="cursor-pointer text-foreground">{say("Detalhes da estrutura")}</summary>
        <p className="mt-2">{parsed.error}</p>
        {origin ? <p className="mt-2 break-words">{say("Origem registrada:")} {origin}</p> : null}
      </details>
    </div>;
  }
  const ready = status === 'ready';
  const atom = selection?.kind === 'atom' ? model.atoms.find((a) => a.id === selection.id) : null;
  const bond = selection?.kind === 'bond' ? model.bonds.find((b) => b.id === selection.id) : null;
  const distance = measured.length === 2 ? model.distance(measured[0], measured[1]) : null;
  const residues = sequence ? sequenceTokens(sequence) : [];
  const residueCount = residues.length === 1 ? say("1 aminoácido") : `${residues.length} ${say("aminoácidos")}`;
  const clear = () => { setSelection(null); setMeasured([]); setResidue(null); };
  const toggleExpand = () => {
    setExpanded((value) => !value);
    if (expanded) requestAnimationFrame(() => expandButton.current?.focus());
  };
  const tool = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40';

  return (
    <div ref={root} data-testid="molecular-explorer" data-render-state={status}
      data-style={style} data-expanded={expanded} role={expanded ? 'dialog' : undefined}
      aria-modal={expanded || undefined} aria-label={expanded ? `Explorar ${name}` : undefined}
      className={expanded ? 'fixed inset-0 z-[100] overflow-y-auto bg-background p-4 sm:p-6' : 'min-w-0'}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div><p className="text-xs font-semibold uppercase tracking-widest text-accent">{say("Explore a molécula")}</p>
          <h3 className="mt-1 text-xl font-semibold">{name} {say("em 3D")}</h3>
          {ready ? <p className="mt-2 text-sm text-muted">{say("Gire para ver. Selecione para entender.")}</p> : null}</div>
        <span className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-xs text-accent">
          {calculated ? say("Modelo 3D calculado") : say("Estrutura publicada")}
        </span>
      </div>

      <div role="group" aria-label={say("Ferramentas da molécula")} className="flex flex-wrap gap-2 py-4">
        <button type="button" className={tool} aria-pressed={mode === 'select'} onClick={() => setMode('select')}><Atom className="size-4" aria-hidden />{say("Selecionar")}</button>
        <button type="button" className={tool} aria-pressed={mode === 'measure'} onClick={() => { setMode('measure'); setMeasured([]); }}><Ruler className="size-4" aria-hidden />{say("Medir")}</button>
        <label className="sr-only" htmlFor={`${uid}-style`}>{say("Representação")}</label>
        <select id={`${uid}-style`} disabled={!ready} className={tool} value={style} onChange={(e) => setStyle(e.target.value as MolecularDisplay['style'])}>
          <option value="both">{say("Átomos + ligações")}</option><option value="atoms">{say("Átomos")}</option><option value="bonds">{say("Ligações")}</option>
        </select>
        <button type="button" className={tool} aria-pressed={!hydrogen} onClick={() => {
          setHydrogen((value) => !value); clear();
        }}>{hydrogen ? say("Ocultar H") : say("Mostrar H")}</button>
        <button type="button" className={tool} disabled={!ready} aria-pressed={labels}
          aria-describedby={labelNotice ? `${uid}-labels` : undefined}
          onClick={() => {
            if (model.atoms.length > 80) {
              setLabels(false);
              setLabelNotice(true);
              return;
            }
            setLabelNotice(false);
            setLabels((value) => !value);
          }}>{say("Rótulos")}</button>
        {labelNotice ? <p id={`${uid}-labels`} role="status" className="basis-full text-xs text-muted">{say("Os rótulos ficam só nos modelos pequenos.")}</p> : null}
        <button type="button" className={tool} disabled={!ready} aria-pressed={motion} onClick={() => setMotion((value) => !value)}><RotateCcw className="size-4" aria-hidden />{motion ? say("Pausar giro") : say("Girar")}</button>
        <button type="button" className={tool} disabled={!ready} onClick={() => controller.current?.center()} aria-label={say("Centralizar molécula")}><Crosshair className="size-4" /></button>
        <button type="button" ref={expandButton} className={tool} onClick={toggleExpand} aria-label={expanded ? say("Recolher explorador") : say("Ampliar explorador")}>{expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button>
      </div>

      <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="relative min-w-0 bg-background">
          <div ref={host} role="group" tabIndex={ready ? 0 : -1} inert={!ready} aria-label={say("Vista 3D. Setas giram; Shift e setas movem; mais e menos ajustam o zoom.")}
            className={expanded ? 'h-[55vh] min-h-80 outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-accent' : 'h-[360px] sm:h-[470px] outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-accent'}
            style={{ background: 'radial-gradient(ellipse at 50% 55%, #20376888, transparent 70%)' }}
            onKeyDown={(event) => {
              const directions = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out' } as const;
              const direction = directions[event.key as keyof typeof directions];
              if (direction) {
                event.preventDefault();
                if (event.shiftKey && direction !== 'in' && direction !== 'out') {
                  controller.current?.pan(direction === 'left' ? -1 : direction === 'right' ? 1 : 0,
                    direction === 'up' ? 1 : direction === 'down' ? -1 : 0);
                } else controller.current?.navigate(direction);
              }
            }} />
          {!ready ? <div className="absolute inset-0 flex items-center justify-center p-6 text-center" role="status">
            <div className="max-w-xs rounded-2xl border border-border bg-card/95 p-6">
              <Atom className="mx-auto mb-3 size-10 text-accent" aria-hidden />
              <p className="font-medium">{status === 'loading' ? say("Preparando a molécula…") : say("A vista 3D não carregou.")}</p>
              {status === 'error' ? <><p className="mt-2 text-sm text-muted">{say("Você ainda pode consultar os átomos e medir distâncias pelos campos de seleção.")}</p><button type="button" className={`${tool} mt-4`} onClick={() => setRetry((value) => value + 1)}>{say("Tentar novamente")}</button></> : null}
            </div>
          </div> : null}
          {ready ? <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3">
            <p className="rounded-full bg-background/85 px-3 py-2 text-xs text-muted">{model.atoms.length} {say("átomos ·")} {model.bonds.length} {say("ligações")}</p>
            <div className="flex gap-1"><button type="button" className={tool} aria-label={say("Aproximar molécula")} onClick={() => controller.current?.navigate('in')}><Plus className="size-4" /></button><button type="button" className={tool} aria-label={say("Afastar molécula")} onClick={() => controller.current?.navigate('out')}><Minus className="size-4" /></button></div>
          </div> : null}
        </div>

        <aside className="min-w-0 space-y-4 bg-card p-5" aria-label={say("Detalhes da molécula")}>
          <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-semibold">{mode === 'measure' ? say("Medir distância") : say("Seleção")}</h4><button type="button" onClick={clear} className="rounded-lg p-2 text-muted hover:text-foreground" aria-label={say("Limpar seleção")}><X className="size-4" /></button></div>
          <p className="text-xs leading-relaxed text-muted">{mode === 'measure' ? say("Escolha dois átomos. A distância usa as coordenadas do modelo.") : say("Clique em um átomo ou ligação. Você também pode escolher abaixo.")}</p>
          <div className="space-y-3">
            <label className="block text-xs text-muted" htmlFor={`${uid}-atom`}>{say("Átomo")}
              <select id={`${uid}-atom`} aria-label={say("Átomo")} className={`${tool} mt-1 w-full`} value={atom?.id ?? ''} onChange={(e) => choose(e.target.value ? { kind: 'atom', id: Number(e.target.value) } : null)}>
                <option value="">{say("Escolher átomo")}</option>{model?.atoms.filter((a) => hydrogen || a.element !== 'H').map((a) => <option key={a.id} value={a.id}>{a.element} · {a.id} — {say(elements[a.element]?.name ?? a.element)}</option>)}
              </select>
            </label>
            <label className="block text-xs text-muted" htmlFor={`${uid}-bond`}>{say("Ligação")}
              <select id={`${uid}-bond`} aria-label={say("Ligação")} className={`${tool} mt-1 w-full`} value={bond?.id ?? ''} onChange={(e) => choose(e.target.value ? { kind: 'bond', id: Number(e.target.value) } : null)}>
                <option value="">{say("Escolher ligação")}</option>{model?.bonds.filter((b) => hydrogen || (model.atoms[b.from - 1].element !== 'H' && model.atoms[b.to - 1].element !== 'H')).map((b) => <option key={b.id} value={b.id}>{b.from} ↔ {b.to} {say("· ligação")} {b.id}</option>)}
              </select>
            </label>
          </div>
          {atom || bond || residue !== null || mode === 'measure' ? (
            <div aria-live="polite" aria-atomic="true" className="rounded-xl border border-accent/20 bg-accent/5 p-4 text-sm" data-testid="molecular-inspector">
              {atom ? <><p className="font-semibold">{say(elements[atom.element]?.name ?? atom.element)} {say("· átomo")} {atom.id}</p><p className="mt-2 font-mono text-xs text-muted">x {atom.x.toFixed(3)} {say("· y")} {atom.y.toFixed(3)} {say("· z")} {atom.z.toFixed(3)} Å</p></> : null}
              {bond ? <><p className="font-semibold">{say("Ligação")} {bond.id}</p><p className="mt-2 text-muted">{say("Átomos")} {bond.from} {say("e")} {bond.to} · {say(({ 1: 'simples', 2: 'dupla', 3: 'tripla', 4: 'aromática' } as Record<number, string>)[bond.order])}</p></> : null}
              {!atom && !bond && residue !== null ? <p className="text-muted">{`${residues[residue]} · posição ${residue + 1}. O registro não associa este resíduo a átomos específicos.`}</p> : null}
              {mode === 'measure' ? <p className="mt-3 border-t border-accent/20 pt-3 font-mono text-accent" data-testid="molecular-distance">{distance === null ? `${measured.length}/2 átomos escolhidos` : `${distance.toFixed(3)} Å`}</p> : null}
            </div>
          ) : null}
          <details className="text-xs text-muted"><summary className="cursor-pointer py-2 text-foreground">{say("Como explorar")}</summary><p className="mt-2 leading-relaxed">{say("Arraste para girar. Use dois dedos ou o botão direito para mover. A roda e os botões +/− ajustam o zoom. No teclado, foque a vista: setas giram, Shift + setas movem e +/− ajustam o zoom. Escolha átomos e ligações pelos campos acima. Ligações aromáticas têm um traço contínuo e outro pontilhado.")}</p></details>
          <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted">{calculated ? say("Geometria calculada. Não representa uma estrutura experimental nem permite concluir efeitos no organismo.") : say("Geometria do registro publicado. A forma, por si só, não demonstra efeitos no organismo.")}</p>
          {origin ? <details className="text-xs text-muted"><summary className="cursor-pointer py-2 text-foreground">{say("Origem do modelo")}</summary><p className="mt-2 break-words leading-relaxed">{say("Origem registrada:")} {origin}</p></details> : null}
          {ready ? <button type="button" className="text-xs text-muted underline underline-offset-4" aria-pressed={showFps} onClick={() => setShowFps((value) => !value)}>{showFps ? `${fps} FPS · ocultar desempenho` : say("Desempenho da vista")}</button> : null}
        </aside>
      </div>

      {residues.length ? <section className="mt-5" aria-label={say("Sequência de aminoácidos")}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-sm font-medium">{say("Uma cadeia,")} {residueCount}</h4><span className="text-xs text-muted">{say("Selecione uma posição")}</span></div>
        <div className="flex flex-wrap gap-2">{residues.map((value, index) => <button type="button" key={`${index}-${value}`} aria-pressed={residue === index}
          className="flex min-h-12 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10"
          onClick={() => { clear(); setResidue(index); }}><span className="text-[10px] text-muted">{index + 1}</span><span className="font-mono">{value}</span></button>)}</div>
      </section> : null}
      <CompositionChart atoms={model.atoms} />
    </div>
  );
}

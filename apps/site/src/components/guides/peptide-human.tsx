'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@x-nurse/ui';
import type { BodySceneState } from '@x-nurse/ui/scenes';
import { useSiteLocale } from '../site-locale-provider';

type Command = { command: 'play'; value: boolean }
| { command: 'pose'; value: number }
| { command: 'view'; value: 'body' | 'face' | 'back' | 'effect' | 'hands-left' | 'hands-right' }
| { command: 'zoom'; value: -1 | 1 }
| { command: 'appearance'; value: 'dark' | 'light' }
| { command: 'scene'; value: BodySceneState }
| { command: 'active'; value: boolean }
| { command: 'age'; value: number };

const poses = [
  [1, 'Repouso', 'Relaxed'], [6, 'Duplo bíceps', 'Double biceps'],
  [13, 'Peito lateral', 'Side chest'], [22, 'Costas', 'Back'], [30, 'Clássica', 'Classic'],
] as const;
const button = 'min-h-9 rounded-full border border-border px-3 text-xs text-foreground hover:border-[var(--domain)] disabled:opacity-40';

/** 005/FR-057: the reviewed renderer, mounted only in the visible responsive hero. */
export function PeptideHuman({
  className, controlsTarget, scene, age = 0, onAgeChange, active = true,
}: {
  className?: string;
  controlsTarget?: HTMLElement | null;
  scene?: BodySceneState;
  age?: number;
  onAgeChange?: (age: number) => void;
  active?: boolean;
}) {
  const locale = useSiteLocale();
  const english = locale === 'en';
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pose, setPose] = useState(6);
  const [reduced, setReduced] = useState(false);
  const [appearance, setAppearance] = useState<'dark' | 'light'>('dark');
  const motionLabel = playing ? 'Pausar humano' : 'Movimentar humano';
  const englishMotionLabel = playing ? 'Pause human' : 'Animate human';
  const send = (command: Command) => frame.current?.contentWindow?.postMessage({ type: 'peptide-human-command', ...command }, window.location.origin);

  useEffect(() => {
    const element = document.documentElement;
    const follow = () => setAppearance(
      getComputedStyle(element).colorScheme === 'light' ? 'light' : 'dark',
    );
    const observer = new MutationObserver(follow);
    follow();
    observer.observe(element, { attributes: true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (ready) {
      frame.current?.contentWindow?.postMessage({
        type: 'peptide-human-command', command: 'appearance', value: appearance,
      }, window.location.origin);
    }
  }, [appearance, ready]);
  useEffect(() => {
    if (ready) {
      frame.current?.contentWindow?.postMessage({
        type: 'peptide-human-command', command: 'active', value: active,
      }, window.location.origin);
    }
  }, [active, ready]);
  useEffect(() => {
    if (ready && scene) {
      frame.current?.contentWindow?.postMessage({
        type: 'peptide-human-command', command: 'scene', value: scene,
      }, window.location.origin);
    }
  }, [scene, ready]);
  useEffect(() => {
    if (ready) {
      frame.current?.contentWindow?.postMessage({
        type: 'peptide-human-command', command: 'age', value: age,
      }, window.location.origin);
    }
  }, [age, ready]);

  useEffect(() => {
    const node = root.current;
    if (!node) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry?.isIntersecting ?? false);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const follow = () => setReduced(media.matches);
    follow();
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);
  useEffect(() => {
    setReady(false);
    setFailed(false);
    if (!visible) return undefined;
    const timeout = window.setTimeout(() => setFailed(true), 30_000);
    const receive = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin
        || event.source !== frame.current?.contentWindow) return;
      const value = event.data;
      if (!value || typeof value !== 'object' || !('type' in value)
        || value.type !== 'peptide-human-state') return;
      if ('failed' in value && value.failed === true) {
        setFailed(true);
        window.clearTimeout(timeout);
      }
      if ('ready' in value && value.ready === true && 'playing' in value && typeof value.playing === 'boolean') {
        window.clearTimeout(timeout);
        setReady(true);
        setFailed(false);
        setPlaying(value.playing);
      }
    };
    window.addEventListener('message', receive);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
  }, [visible, attempt]);

  const controls = (
      <div className="grid gap-2" aria-label={english ? 'Human controls' : 'Controles do humano'}>
        <div className="flex flex-wrap gap-1" role="group" aria-label={english ? 'Bodybuilding poses' : 'Poses do humano'}>
          {poses.map(([time, pt, en]) => <button key={time} type="button" disabled={!ready} aria-pressed={!playing && pose === time} className={cn(button, !playing && pose === time && 'border-[var(--domain)]')} onClick={() => { setPose(time); send({ command: 'pose', value: time }); }}>{english ? en : pt}</button>)}
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={english ? 'Camera' : 'Câmera'}>
          <button type="button" disabled={!ready || reduced} aria-pressed={playing} className={button} onClick={() => send({ command: 'play', value: !playing })}>{english ? englishMotionLabel : motionLabel}</button>
          <button type="button" disabled={!ready} className={button} onClick={() => send({ command: 'view', value: 'face' })}>{english ? 'Face' : 'Rosto'}</button>
          <button type="button" disabled={!ready} className={button}
            onClick={() => send({ command: 'view', value: 'hands-left' })}>
            {english ? 'Left hand' : 'Mão esquerda'}</button>
          <button type="button" disabled={!ready} className={button}
            onClick={() => send({ command: 'view', value: 'hands-right' })}>
            {english ? 'Right hand' : 'Mão direita'}</button>
          {scene?.channels.length ? <button type="button" disabled={!ready} className={button}
            onClick={() => send({ command: 'view', value: 'effect' })}>
            {english ? 'Effect detail' : 'Detalhe do efeito'}</button> : null}
          <button type="button" disabled={!ready} className={button} aria-label={english ? 'Reset camera' : 'Voltar a câmera'} onClick={() => send({ command: 'view', value: 'body' })}>{english ? 'Body' : 'Corpo'}</button>
          <button type="button" disabled={!ready} className={button} aria-label={english ? 'Zoom out' : 'Afastar'} onClick={() => send({ command: 'zoom', value: -1 })}>−</button>
          <button type="button" disabled={!ready} className={button} aria-label={english ? 'Zoom in' : 'Aproximar'} onClick={() => send({ command: 'zoom', value: 1 })}>+</button>
        </div>
        {onAgeChange && (age > 0 || scene?.channels.some((item) => ['skin', 'expression', 'scar'].includes(item.feature))) ? <label className="grid gap-1 text-xs text-muted">
          {english ? 'Skin reference · adult to mature' : 'Referência da pele · adulta a madura'}
          <input type="range" min={0} max={1} step={0.05} value={age}
            aria-label={english ? 'Reference aging' : 'Envelhecimento de referência'}
            onChange={(event) => onAgeChange(Number(event.target.value))}
            className="h-8 w-full accent-[var(--domain)]" />
        </label> : null}
      </div>
  );
  return (
    <div ref={root} data-character="v39" data-compound={scene?.compound} data-ready={ready} className={cn('relative grid min-h-0', className)}>
      <div className="relative min-h-0 overflow-hidden">
        {visible ? <iframe
          key={attempt}
          ref={frame}
          src={`/peptide-human/v39/viewer.html?integration=4&lang=${locale}`}
          title={english ? 'Interactive human in 3D' : 'Humano interativo em 3D'}
          className="absolute inset-0 size-full border-0"
          style={{ colorScheme: appearance }}
          onError={() => setFailed(true)}
        /> : null}
        {!ready && !failed ? <p role="status" className="absolute inset-x-4 top-1/2 text-center text-sm text-muted">{english ? 'Loading the human…' : 'Carregando o humano…'}</p> : null}
        {failed ? <div role="alert" className="absolute inset-0 grid place-content-center gap-3 bg-background p-4 text-center text-sm">
          <p>{english ? 'The human could not be loaded.' : 'Não foi possível carregar o humano.'}</p>
          <button type="button" className={button} onClick={() => setAttempt((value) => value + 1)}>{english ? 'Try again' : 'Tentar de novo'}</button>
        </div> : null}
      </div>
      {controlsTarget ? createPortal(controls, controlsTarget) : controls}
    </div>
  );
}

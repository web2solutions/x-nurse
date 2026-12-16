'use client';

import {
  useEffect, useRef, useState, type PointerEvent, type ReactNode,
} from 'react';
import { cn } from '../../../cn';
import MolecularStructure from '../../../molecular-structure';

type Connection = { connection?: { saveData?: boolean } };

/**
 * The published 3D structure of an item, on its card. `poster` is what the server sends; it stays
 * when the structure cannot be read, when there is no WebGL, and when the visitor saves data. The
 * structure is read only when the card comes near the view.
 */
export function MoleculeThumb({ source, poster, className }: {
  /** The address of the published SDF or PDB text. */
  source: string; poster: ReactNode; className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hung = useRef<{ point: (at: { x: number; y: number } | null) => void } | null>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const target = canvas.current;
    if (!target || (navigator as Connection).connection?.saveData) return undefined;
    const stop = new AbortController();
    let remove = () => {};
    const load = async () => {
      const response = await fetch(source, { signal: stop.signal });
      if (!response.ok) return;
      const model = MolecularStructure.read(await response.text());
      const { default: hangMolecule } = await import('./molecule-gallery');
      if (stop.signal.aborted) return;
      const place = hangMolecule(target, model);
      hung.current = place;
      remove = place.remove;
      setLive(true);
    };
    const near = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      near.disconnect();
      // The poster already shows the item, so a failed structure changes nothing on the card.
      load().catch(() => {});
    }, { rootMargin: '300px' });
    near.observe(target);
    return () => {
      stop.abort();
      near.disconnect();
      remove();
      hung.current = null;
      setLive(false);
    };
  }, [source]);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    hung.current?.point({
      x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
      y: ((event.clientY - rect.top) / rect.height) * 2 - 1,
    });
  };
  return (
    <div className={cn('relative', className)} onPointerMove={move} onPointerLeave={() => hung.current?.point(null)} data-molecule={live ? 'live' : 'poster'}>
      <div className={cn('grid size-full place-items-center transition-opacity duration-500 motion-reduce:transition-none', live && 'opacity-0')}>{poster}</div>
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
    </div>
  );
}

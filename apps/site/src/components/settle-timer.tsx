'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useSiteSay } from './site-locale-provider';

/** A local countdown for letting the powder dissolve; nothing leaves the browser. */
export function SettleTimer({ seconds = 120 }: { seconds?: number }) {
  const say = useSiteSay();

  const [left, setLeft] = useState(seconds);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => setLeft((value) => Math.max(value - 1, 0)), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (left === 0) setRunning(false);
  }, [left]);
  const done = 1 - left / seconds;
  const mm = String(Math.floor(left / 60)).padStart(1, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className="public-surface flex flex-wrap items-center gap-5 p-5">
      <svg viewBox="0 0 64 64" className="size-20 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="6" />
        <circle cx="32" cy="32" r="28" fill="none" stroke="var(--color-primary, #4265f9)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${done * 175.9} 175.9`} />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-3xl font-semibold text-foreground" aria-live="polite" aria-atomic="true">{mm}:{ss}</p>
        <p className="mt-1 text-xs">{left === 0 ? say('Tempo concluído. Confira se a solução ficou límpida.') : say('Deixe o pó dissolver; gire suavemente se preciso, sem agitar.')}</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setRunning((r) => !r)} disabled={left === 0} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
          {running ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {say(running ? 'Pausar' : 'Iniciar')}
        </button>
        <button type="button" onClick={() => { setRunning(false); setLeft(seconds); }} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm">
          <RotateCcw className="size-4" aria-hidden />{say('Reiniciar')}
        </button>
      </div>
    </div>
  );
}

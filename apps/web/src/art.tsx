import type { ReactNode } from 'react';
import { cn } from '@x-nurse/ui';

/**
 * Inline SVG art and data visualization for the customer app (009/FR-009).
 * Everything is hand-drawn against the shared "Laboratório escuro" tokens:
 * dark surfaces, electric-blue strokes. Amber is reserved for transient
 * warnings (--color-warning); accent is the second blue, used here only as
 * decorative contrast, never as a warning cue. No external assets.
 */

// The adherence sparkline returns with the real adherence API slice; the POC series
// was removed in the merge with the schedule/inventory APIs (constitution: no fakes).

function ArtFrame({
  className, children, label,
}: { className?: string; children: ReactNode; label: string }) {
  return (
    <svg viewBox="0 0 240 160" role="img" aria-label={label} className={cn('h-auto w-full', className)}>
      {children}
    </svg>
  );
}

/** Flask, orbit dots, and a rising dashed path: the "area under construction" motif. */
export function ComingSoonArt({ className }: { className?: string }) {
  return (
    <ArtFrame label="Ilustração de um frasco de laboratório em preparação" className={className}>
      <rect x="12" y="12" width="216" height="136" rx="14" className="fill-surface stroke-border" />
      <path d="M28 128 C 70 96, 96 112, 132 76 S 190 44, 212 36" fill="none" className="stroke-primary/50" strokeWidth="2" strokeDasharray="5 6" strokeLinecap="round" />
      <circle cx="212" cy="36" r="4" className="fill-primary" />
      <g className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M104 52 h24" />
        <path d="M110 52 v16 l-16 30 a8 8 0 0 0 7 12 h30 a8 8 0 0 0 7 -12 l-16 -30 v-16" />
      </g>
      <path d="M99 92 h34 l6 11 a6 6 0 0 1 -5 9 h-36 a6 6 0 0 1 -5 -9 z" className="fill-primary/25" />
      <circle cx="112" cy="102" r="2" className="fill-primary" />
      <circle cx="122" cy="98" r="1.6" className="fill-primary" />
      <circle cx="118" cy="107" r="1.3" className="fill-primary" />
      <g className="fill-accent">
        <circle cx="60" cy="48" r="2.5" />
        <circle cx="184" cy="112" r="2.5" />
        <circle cx="168" cy="52" r="1.8" />
      </g>
      <g className="fill-primary/60">
        <circle cx="48" cy="96" r="1.8" />
        <circle cx="196" cy="84" r="1.8" />
        <circle cx="76" cy="128" r="1.8" />
      </g>
      <path d="M56 44 l6 6 M62 44 l-6 6" className="stroke-accent" strokeWidth="2" strokeLinecap="round" />
    </ArtFrame>
  );
}

/** Broken route: a dashed path that stops before a question-mark pin. */
export function NotFoundArt({ className }: { className?: string }) {
  return (
    <ArtFrame label="Ilustração de um caminho tracejado interrompido" className={className}>
      <rect x="12" y="12" width="216" height="136" rx="14" className="fill-surface stroke-border" />
      <circle cx="40" cy="116" r="5" className="fill-primary" />
      <path d="M46 116 C 80 116, 84 60, 118 60 C 140 60, 146 78, 160 78" fill="none" className="stroke-primary/60" strokeWidth="2.5" strokeDasharray="6 7" strokeLinecap="round" />
      <path d="M160 78 h12" className="stroke-danger" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M166 72 l12 12 M178 72 l-12 12" className="stroke-danger" strokeWidth="2.5" strokeLinecap="round" />
      <g>
        <circle cx="204" cy="44" r="14" className="fill-danger/10 stroke-danger/60" strokeWidth="2" />
        <text x="204" y="49" textAnchor="middle" className="fill-danger" fontSize="16" fontWeight="700" fontFamily="var(--font-sans)">?</text>
      </g>
      <g className="fill-subtle/70">
        <circle cx="72" cy="40" r="1.8" />
        <circle cx="96" cy="128" r="1.8" />
        <circle cx="196" cy="120" r="1.8" />
      </g>
    </ArtFrame>
  );
}

export type EmptyArtVariant = 'doses' | 'agenda' | 'estoque' | 'busca' | 'treino';

/** Small spot illustration for empty lists; one composition per domain. */
export function EmptyArt({ variant, className }: { variant: EmptyArtVariant; className?: string }) {
  const labels: Record<EmptyArtVariant, string> = {
    doses: 'Ilustração de uma seringa e um relógio',
    agenda: 'Ilustração de um calendário vazio',
    estoque: 'Ilustração de frascos em uma bandeja',
    busca: 'Ilustração de uma lupa sem resultados',
    treino: 'Ilustração de um halter em um banco de treino',
  };
  return (
    <ArtFrame label={labels[variant]} className={className}>
      {variant === 'doses' ? (
        <g>
          <circle cx="170" cy="52" r="24" className="fill-surface stroke-border" strokeWidth="2" />
          <path d="M170 40 v12 l8 6" fill="none" className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <g className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M52 108 l44 -44" />
            <path d="M88 56 l8 -8 M96 64 l-8 8" />
            <path d="M96 72 l-10 10 M100 80 l-10 10" className="stroke-primary/50" strokeWidth="1.8" />
            <path d="M44 100 l8 8" />
          </g>
          <path d="M60 96 l28 -28 6 6 -28 28 z" className="fill-primary/20" />
          <circle cx="70" cy="124" r="2" className="fill-accent" />
          <circle cx="196" cy="110" r="2" className="fill-accent" />
        </g>
      ) : null}
      {variant === 'agenda' ? (
        <g>
          <rect x="60" y="36" width="120" height="92" rx="10" className="fill-surface stroke-border" strokeWidth="2" />
          <path d="M60 56 h120" className="stroke-border" strokeWidth="2" />
          <path d="M84 28 v14 M156 28 v14" className="stroke-primary" strokeWidth="3" strokeLinecap="round" />
          <g className="fill-elevated">
            <rect x="72" y="66" width="18" height="12" rx="3" />
            <rect x="98" y="66" width="18" height="12" rx="3" />
            <rect x="124" y="66" width="18" height="12" rx="3" />
            <rect x="72" y="86" width="18" height="12" rx="3" />
          </g>
          <rect x="98" y="86" width="18" height="12" rx="3" className="fill-primary/25 stroke-primary/60" />
          <path d="M150 96 h18 M159 87 v18" className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      ) : null}
      {variant === 'estoque' ? (
        <g>
          <path d="M52 120 h136 l-8 12 h-120 z" className="fill-elevated stroke-border" strokeWidth="2" />
          <g className="stroke-border" strokeWidth="2" fill="none">
            <path d="M76 60 v-8 h16 v8" />
            <rect x="70" y="60" width="28" height="60" rx="6" />
            <path d="M148 60 v-8 h16 v8" />
            <rect x="142" y="60" width="28" height="60" rx="6" />
          </g>
          <path d="M72 92 h24 v22 a6 6 0 0 1 -6 6 h-12 a6 6 0 0 1 -6 -6 z" className="fill-primary/25" />
          <path d="M144 100 h24 v14 a6 6 0 0 1 -6 6 h-12 a6 6 0 0 1 -6 -6 z" className="fill-accent/20" />
          <path d="M112 96 h16 M120 88 v16" className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="120" cy="52" r="10" className="fill-surface stroke-primary/60" strokeWidth="2" strokeDasharray="3 4" />
        </g>
      ) : null}
      {variant === 'busca' ? (
        <g>
          <circle cx="104" cy="72" r="30" className="fill-surface stroke-primary" strokeWidth="2.5" />
          <path d="M126 94 l22 22" className="stroke-primary" strokeWidth="4" strokeLinecap="round" />
          <path d="M92 72 h24 M104 60 v24" className="stroke-border" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M96 66 l16 12 M112 66 l-16 12" className="stroke-subtle" strokeWidth="2" strokeLinecap="round" />
          <g className="fill-subtle/70">
            <circle cx="170" cy="48" r="2" />
            <circle cx="184" cy="72" r="2" />
            <circle cx="168" cy="96" r="2" />
          </g>
        </g>
      ) : null}
      {variant === 'treino' ? (
        <g>
          <rect x="52" y="40" width="136" height="88" rx="12" className="fill-surface stroke-border" strokeWidth="2" />
          {/* diagonal dumbbell: handle plus plate pairs at each end */}
          <path d="M82 98 L158 70" className="stroke-primary" strokeWidth="4" strokeLinecap="round" fill="none" />
          <g className="fill-primary/25 stroke-primary" strokeWidth="2">
            <circle cx="74" cy="102" r="9" />
            <circle cx="89" cy="94" r="6" />
            <circle cx="166" cy="66" r="9" />
            <circle cx="151" cy="74" r="6" />
          </g>
          {/* repetition marks under the dumbbell, like set counters */}
          <g className="stroke-subtle" strokeWidth="2" strokeLinecap="round" fill="none">
            <path d="M92 112 h10" />
            <path d="M108 112 h10" />
            <path d="M124 112 h10" />
          </g>
          <circle cx="60" cy="54" r="2" className="fill-accent" />
          <circle cx="182" cy="112" r="2" className="fill-accent" />
        </g>
      ) : null}
    </ArtFrame>
  );
}

/** Large brand composition for the public split screens: vial, molecule bonds, and a
 * live chart card. */
export function BrandArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 440 360" role="img" aria-label="Composição da marca: frasco, moléculas e gráfico de aderência" className={cn('h-auto w-full', className)}>
      <defs>
        <linearGradient id="brand-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" className="[stop-color:var(--color-primary)]" stopOpacity="0.3" />
          <stop offset="100%" className="[stop-color:var(--color-primary)]" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="brand-glow" cx="0.5" cy="0.4" r="0.7">
          <stop offset="0%" className="[stop-color:var(--color-primary)]" stopOpacity="0.16" />
          <stop offset="100%" className="[stop-color:var(--color-primary)]" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="440" height="360" fill="url(#brand-glow)" />
      {/* molecule bond constellation */}
      <g className="stroke-primary/30" strokeWidth="1.5">
        <path d="M60 70 L118 44 L172 84 M118 44 L150 20" fill="none" />
        <path d="M330 300 L372 262 L410 292" fill="none" />
      </g>
      <g className="fill-primary/50">
        <circle cx="60" cy="70" r="4" />
        <circle cx="118" cy="44" r="6" />
        <circle cx="172" cy="84" r="4" />
        <circle cx="150" cy="20" r="3" />
        <circle cx="330" cy="300" r="4" />
        <circle cx="372" cy="262" r="6" />
        <circle cx="410" cy="292" r="4" />
      </g>
      {/* central vial */}
      <g>
        <rect x="196" y="58" width="48" height="14" rx="4" className="fill-elevated stroke-primary/50" strokeWidth="2" />
        <path d="M204 72 v18 a6 6 0 0 1 -2 4 l-8 12 v84 a14 14 0 0 0 14 14 h24 a14 14 0 0 0 14 -14 v-84 l-8 -12 a6 6 0 0 1 -2 -4 v-18" className="fill-surface stroke-primary" strokeWidth="2.5" fillOpacity="0.9" />
        <path d="M196 130 h48 v60 a14 14 0 0 1 -14 14 h-20 a14 14 0 0 1 -14 -14 z" className="fill-primary/25" />
        <path d="M196 130 h48" className="stroke-primary/70" strokeWidth="2" />
        <circle cx="212" cy="160" r="3" className="fill-primary/70" />
        <circle cx="228" cy="178" r="2.2" className="fill-primary/70" />
        <circle cx="220" cy="146" r="1.8" className="fill-primary/70" />
        <path d="M206 84 h8 M206 96 h8 M206 108 h8" className="stroke-subtle" strokeWidth="2" strokeLinecap="round" />
      </g>
      {/* adherence chart card */}
      <g>
        <rect x="252" y="120" width="150" height="104" rx="12" className="fill-card stroke-border" strokeWidth="1.5" />
        <text x="266" y="142" className="fill-subtle" fontSize="10" fontFamily="var(--font-sans)" letterSpacing="1">ADERÊNCIA</text>
        <text x="266" y="164" className="fill-foreground" fontSize="20" fontWeight="700" fontFamily="var(--font-mono)">94%</text>
        <polygon points="266,208 288,196 310,200 332,184 354,188 386,172 386,214 266,214" fill="url(#brand-fill)" />
        <polyline points="266,208 288,196 310,200 332,184 354,188 386,172" fill="none" className="stroke-primary" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="386" cy="172" r="3.5" className="fill-primary" />
      </g>
      {/* dose checklist card */}
      <g>
        <rect x="40" y="200" width="168" height="112" rx="12" className="fill-card stroke-border" strokeWidth="1.5" />
        <text x="54" y="222" className="fill-subtle" fontSize="10" fontFamily="var(--font-sans)" letterSpacing="1">DOSES DE HOJE</text>
        <g>
          <circle cx="62" cy="242" r="7" className="fill-success/15 stroke-success" strokeWidth="1.5" />
          <path d="M58.5 242 l2.5 2.5 4.5 -5" fill="none" className="stroke-success" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="76" y="238" width="88" height="8" rx="4" className="fill-elevated" />
        </g>
        <g>
          <circle cx="62" cy="266" r="7" className="fill-success/15 stroke-success" strokeWidth="1.5" />
          <path d="M58.5 266 l2.5 2.5 4.5 -5" fill="none" className="stroke-success" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="76" y="262" width="64" height="8" rx="4" className="fill-elevated" />
        </g>
        <g>
          <circle cx="62" cy="290" r="7" className="fill-accent/15 stroke-accent" strokeWidth="1.5" />
          <circle cx="62" cy="290" r="2" className="fill-accent" />
          <rect x="76" y="286" width="76" height="8" rx="4" className="fill-elevated" />
        </g>
      </g>
      {/* accent syringe */}
      <g className="stroke-accent" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M316 60 l52 52" />
        <path d="M360 44 l8 -8 M368 52 l-8 8" />
        <path d="M308 68 l-8 -8" />
      </g>
      <path d="M324 66 l32 32 5 -5 -32 -32 z" className="fill-accent/20" />
      <circle cx="40" cy="330" r="2" className="fill-accent" />
      <circle cx="420" cy="120" r="2" className="fill-accent" />
    </svg>
  );
}

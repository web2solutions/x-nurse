/** Decorative domain artwork, never a depiction of a specific food or exercise technique. */
export function PublicLearningArt({ kind }: { kind: 'nutrition' | 'training' }) {
  return (
    <svg viewBox="0 0 280 200" fill="none" aria-hidden className="h-auto w-full">
      <circle cx="140" cy="100" r="84" stroke="currentColor" className="text-primary/15" strokeDasharray="3 7" />
      {kind === 'nutrition' ? (
        <g strokeWidth="2">
          <ellipse cx="140" cy="165" rx="70" ry="8" className="fill-primary/10" />
          <circle cx="140" cy="96" r="64" className="fill-background/70 stroke-primary/60" />
          <circle cx="140" cy="96" r="48" className="fill-card stroke-primary/25" />
          <path d="M61 47v40M51 47v25q0 14 10 14t10-14V47M61 86v62M219 47q-15 19-15 49h15V47Zm0 49v52" className="stroke-primary/70" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M119 109c-17-23-3-45 27-44 4 29-4 48-27 44Z" className="fill-accent/15 stroke-accent" />
          <path d="m120 108 18-31M151 119c-6-16 7-32 24-29 0 20-8 31-24 29Z" className="stroke-accent/70" strokeLinecap="round" />
          <circle cx="147" cy="137" r="4" className="fill-primary stroke-none" />
          <circle cx="162" cy="136" r="3" className="fill-primary/60 stroke-none" />
        </g>
      ) : (
        <g strokeWidth="2.5" strokeLinecap="round">
          <ellipse cx="140" cy="163" rx="79" ry="8" className="fill-primary/10" />
          <path d="m59 112 154-37" className="stroke-accent/70" />
          <g transform="rotate(-14 140 100)" className="stroke-primary">
            <path d="M49 100h182" />
            <rect x="65" y="69" width="16" height="62" rx="5" className="fill-primary/20" />
            <rect x="46" y="79" width="15" height="42" rx="5" className="fill-card" />
            <rect x="199" y="69" width="16" height="62" rx="5" className="fill-primary/20" />
            <rect x="219" y="79" width="15" height="42" rx="5" className="fill-card" />
          </g>
          <path d="M107 46h38M107 53h21M167 145h27M167 152h18" className="stroke-primary/40" />
        </g>
      )}
    </svg>
  );
}

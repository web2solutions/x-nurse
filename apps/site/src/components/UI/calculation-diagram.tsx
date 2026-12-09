/** A visual explanation of the existing local arithmetic, never a dose recommendation. */
export function CalculationDiagram({ mass, water, concentration }: {
  mass: number; water: number; concentration: number;
}) {
  const format = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-background p-4">
      <svg viewBox="0 0 440 145" className="w-full text-primary" role="img" aria-label={`${format(mass)} mg divididos por ${format(water)} mL resultam em ${format(concentration)} mg/mL`}>
        <path d="M80 70H360" stroke="currentColor" strokeDasharray="4 6" opacity=".45" />
        <g stroke="currentColor" fill="var(--color-surface)" strokeWidth="2">
          <path d="M45 27h40v15H45zM49 42h32v13l9 15v43a7 7 0 0 1-7 7H47a7 7 0 0 1-7-7V70l9-15z" />
          <path d="M220 25c-14 19-28 35-28 53a28 28 0 0 0 56 0c0-18-14-34-28-53z" />
          <circle cx="370" cy="75" r="42" />
        </g>
        <path d="M41 88h48v25a6 6 0 0 1-6 6H47a6 6 0 0 1-6-6z" fill="currentColor" opacity=".2" />
        <g textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="13">
          <text x="65" y="83">{format(mass)} mg</text><text x="220" y="83">{format(water)} mL</text>
          <text x="370" y="72" fontSize="20" fontWeight="600">{format(concentration)}</text><text x="370" y="91">mg/mL</text>
        </g>
      </svg>
      <figcaption className="text-center text-xs leading-relaxed text-muted">Massa do frasco ÷ volume de água = concentração da solução</figcaption>
    </figure>
  );
}

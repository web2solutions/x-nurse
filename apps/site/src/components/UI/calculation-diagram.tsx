'use client';

import { useSiteNumber, useSiteSay } from '../site-locale-provider';

/** A visual explanation of the existing local arithmetic, never a dose recommendation. */
export function CalculationDiagram({
  mass, water, concentration, flow = 'row',
}: {
  mass: number; water: number; concentration: number; flow?: 'row' | 'column';
}) {
  const say = useSiteSay();
  const number = useSiteNumber();

  const format = (value: number) => number(value, 2);
  const fill = Math.min(1, Math.max(0.15, water / 3));
  const liquidHeight = 10 + fill * 16;
  const liquidY = 112 - liquidHeight;
  const label = `${format(mass)} mg ${say('divididos por')} ${format(water)} mL ${say('resultam em')} ${format(concentration)} mg/mL`;
  const vial = (
    <g stroke="currentColor" fill="var(--color-surface)" strokeWidth="2">
      <path d="M45 27h40v15H45zM49 42h32v13l9 15v43a7 7 0 0 1-7 7H47a7 7 0 0 1-7-7V70l9-15z" />
    </g>
  );
  const drop = (
    <g stroke="currentColor" fill="var(--color-surface)" strokeWidth="2">
      <path d="M220 25c-14 19-28 35-28 53a28 28 0 0 0 56 0c0-18-14-34-28-53z" />
    </g>
  );
  const result = (
    <g stroke="currentColor" fill="var(--color-surface)" strokeWidth="2">
      <circle cx="370" cy="75" r="42" />
    </g>
  );
  const caption = (
    <figcaption className="text-center text-xs leading-relaxed text-muted">
      {say('Massa do frasco ÷ volume de água = concentração da solução')}
    </figcaption>
  );
  if (flow === 'column') {
    return (
      <figure className="overflow-hidden rounded-xl border border-border bg-background p-4 sm:flex sm:h-full sm:flex-col">
        <svg viewBox="0 0 440 145" className="w-full text-primary sm:hidden" role="img" aria-label={label}>
          <path d="M80 70H360" stroke="currentColor" strokeDasharray="4 6" opacity=".45" />
          <rect x="42" y={liquidY} width="46" height={liquidHeight} rx="6" fill="currentColor" opacity=".2" />
          {vial}
          {drop}
          {result}
          <g textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="13">
            <text x="65" y="80">{format(mass)} mg</text>
            <text x="220" y="83">{format(water)} mL</text>
            <text x="370" y="72" fontSize="20" fontWeight="600">{format(concentration)}</text>
            <text x="370" y="91">mg/mL</text>
          </g>
        </svg>
        <svg viewBox="0 0 170 230" className="hidden h-full min-h-0 w-full flex-1 text-primary sm:block" preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
          <path d="M85 18V208" stroke="currentColor" strokeDasharray="4 6" opacity=".45" />
          <g transform="translate(85 42) scale(0.5) translate(-65 -73)">
            <rect x="42" y={liquidY} width="46" height={liquidHeight} rx="6" fill="currentColor" opacity=".2" />
            {vial}
          </g>
          <text x="85" y="78" textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="13">{format(mass)} mg</text>
          <g transform="translate(85 118) scale(0.48) translate(-220 -66)">{drop}</g>
          <text x="85" y="150" textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="13">{format(water)} mL</text>
          <g transform="translate(85 190) scale(0.58) translate(-370 -75)">{result}</g>
          <text x="85" y="188" textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="15" fontWeight="600">{format(concentration)}</text>
          <text x="85" y="202" textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="11">mg/mL</text>
        </svg>
        {caption}
      </figure>
    );
  }
  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-background p-4">
      <svg viewBox="0 0 440 145" className="w-full text-primary" role="img" aria-label={label}>
        <path d="M80 70H360" stroke="currentColor" strokeDasharray="4 6" opacity=".45" />
        <rect x="42" y={liquidY} width="46" height={liquidHeight} rx="6" fill="currentColor" opacity=".2" />
        {vial}
        {drop}
        {result}
        <g textAnchor="middle" fill="var(--color-foreground)" fontFamily="var(--font-sans)" fontSize="13">
          <text x="65" y="80">{format(mass)} mg</text>
          <text x="220" y="83">{format(water)} mL</text>
          <text x="370" y="72" fontSize="20" fontWeight="600">{format(concentration)}</text>
          <text x="370" y="91">mg/mL</text>
        </g>
      </svg>
      {caption}
    </figure>
  );
}

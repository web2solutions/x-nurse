import type { ReactNode } from 'react';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from '../lib/site-say';

const stroke = {
  fill: 'var(--color-surface)',
  stroke: 'currentColor',
  strokeWidth: 1.5,
};

function Art({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 36 36" className="size-9 shrink-0 text-primary" aria-hidden>
      {children}
    </svg>
  );
}

function SyringeMark() {
  return (
    <Art>
      <path d="M7 15h16v7H7z" {...stroke} />
      <path d="M23 18.5h6M5 18.5h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M14 15v7" stroke="currentColor" strokeWidth="1.5" />
    </Art>
  );
}

function HalfLife() {
  return (
    <Art>
      <path d="M4 30h28" stroke="currentColor" strokeWidth="1" opacity=".35" />
      <path d="M4 8c8 0 10 6 14 14s8 8 14 8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M18 8v22" stroke="currentColor" strokeDasharray="2 2" strokeWidth="1" opacity=".55" />
    </Art>
  );
}

function RouteArt({ oral, injectable }: { oral: boolean; injectable: boolean }) {
  if (oral && injectable) {
    return (
      <Art>
        <path d="M4 12h12v5H4z" {...stroke} />
        <path d="M16 14.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="14" y="20" width="16" height="7" rx="3.5" {...stroke} />
        <path d="M22 20v7" stroke="currentColor" strokeWidth="1.5" />
      </Art>
    );
  }
  if (oral && !injectable) {
    return (
      <Art>
        <rect x="6" y="14" width="24" height="8" rx="4" {...stroke} />
        <path d="M18 14v8" stroke="currentColor" strokeWidth="1.5" />
      </Art>
    );
  }
  if (injectable) return <SyringeMark />;
  return (
    <Art>
      <path d="M18 6c-6 8-10 12-10 18a10 10 0 0 0 20 0c0-6-4-10-10-18z" {...stroke} />
    </Art>
  );
}

function Vial() {
  return (
    <Art>
      <path d="M12 6h12v4H12zM13 10h10v3l3 4v8a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2v-8l3-4z" {...stroke} />
      <path d="M11 22h14v5a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2z" fill="currentColor" opacity=".28" />
    </Art>
  );
}

function Thermometer({ cold }: { cold: boolean }) {
  const column = cold ? { y: 16, height: 8 } : { y: 10, height: 14 };
  return (
    <Art>
      <rect x="15" y="5" width="6" height="18" rx="3" {...stroke} />
      <circle cx="18" cy="27" r="5" {...stroke} />
      <rect x="17" y={column.y} width="2" height={column.height} fill="currentColor" />
      <circle cx="18" cy="27" r="2.2" fill="currentColor" />
    </Art>
  );
}

function Cadence({ marks }: { marks: number }) {
  return (
    <Art>
      {Array.from({ length: 7 }, (_, index) => (
        <circle
          key={index}
          cx={5 + index * 4.4}
          cy="18"
          r="1.7"
          fill={index < marks ? 'currentColor' : 'var(--color-surface)'}
          stroke="currentColor"
          strokeWidth="1"
        />
      ))}
    </Art>
  );
}

function Calendar({ days }: { days: number | null }) {
  const filled = days == null ? 0 : Math.min(12, Math.max(1, Math.round((days / 30) * 12)));
  return (
    <Art>
      <rect x="6" y="8" width="24" height="22" rx="2" {...stroke} />
      <path d="M6 14h24M12 6v4M24 6v4" stroke="currentColor" strokeWidth="1.5" />
      {Array.from({ length: 12 }, (_, index) => {
        const col = index % 4;
        const row = Math.floor(index / 4);
        return (
          <rect
            key={index}
            x={9 + col * 5}
            y={17 + row * 4}
            width="3"
            height="2.4"
            rx=".4"
            fill={index < filled ? 'currentColor' : 'transparent'}
            stroke="currentColor"
            strokeWidth=".6"
          />
        );
      })}
    </Art>
  );
}

function coldStorage(storage: string): boolean {
  return /refrig|2\s*[–-]\s*8|frio|gelad|freezer|congel/iu.test(storage);
}

/** How many of seven marks the published cadence fills. Unknown text stays empty. */
function cadenceMarks(frequency: string): number {
  const text = frequency.toLowerCase();
  if (/diár|daily|todo dia|todos os dias|uma vez ao dia|1\s*x/u.test(text)) return 7;
  const times = text.match(/(\d+)\s*(?:x|vezes)/u);
  if (times) return Math.min(7, Number(times[1]));
  if (/seman|week|dia sim|eod/u.test(text)) return 1;
  return 0;
}

function Fact({
  href, label, value, children,
}: {
  href?: string;
  label: string;
  value: string;
  children: ReactNode;
}) {
  const body = (
    <>
      {children}
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide text-muted">{label}</span>
        <span className="block font-mono text-sm text-foreground">{value}</span>
      </span>
    </>
  );
  const className = 'flex items-center gap-2';
  if (!href) return <div className={className}>{body}</div>;
  return <a href={href} className={`${className} hover:text-accent`}>{body}</a>;
}

type FactItem = {
  key: string;
  label: string;
  value: string;
  href?: string;
  art: ReactNode;
};

/** Published facts as small drawings. The value stays the published text. */
export function HeroFacts({
  dose, halfLife, route, oral, injectable, presentation, storage, frequency, afterDays, afterText,
  locale = 'pt',
}: {
  dose: string;
  halfLife: string;
  route: string;
  oral: boolean;
  injectable: boolean;
  presentation: string;
  storage: string;
  frequency: string;
  afterDays: number | null;
  afterText: string;
  locale?: Locale;
}) {
  const items: FactItem[] = [];
  if (dose) {
    items.push({
      key: 'dose', label: siteSay(locale, 'Quantidade usual'), value: dose, art: <SyringeMark />,
    });
  }
  if (halfLife) {
    items.push({
      key: 'life', label: siteSay(locale, 'Meia-vida'), value: halfLife, art: <HalfLife />,
    });
  }
  if (route) {
    items.push({
      key: 'route',
      label: siteSay(locale, 'Via descrita'),
      value: route,
      art: <RouteArt oral={oral} injectable={injectable} />,
    });
  }
  if (presentation) {
    items.push({
      key: 'vial', label: siteSay(locale, 'Apresentação'), value: presentation, art: <Vial />,
    });
  }
  if (storage) {
    items.push({
      key: 'keep',
      label: siteSay(locale, 'Conservação'),
      value: storage,
      art: <Thermometer cold={coldStorage(storage)} />,
    });
  }
  if (frequency) {
    items.push({
      key: 'often',
      label: siteSay(locale, 'Frequência descrita'),
      value: frequency,
      art: <Cadence marks={cadenceMarks(frequency)} />,
    });
  }
  if (afterText) {
    items.push({
      key: 'after',
      label: siteSay(locale, 'Após preparo'),
      value: afterText,
      href: '#armazenamento',
      art: <Calendar days={afterDays} />,
    });
  }
  if (!items.length) return null;
  return (
    <ul className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2" aria-label={siteSay(locale, 'Fatos do registro')}>
      {items.map((item) => (
        <li key={item.key}>
          <Fact href={item.href} label={item.label} value={item.value}>{item.art}</Fact>
        </li>
      ))}
    </ul>
  );
}

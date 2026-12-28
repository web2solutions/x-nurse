import type { BodyFatResultView } from '@x-nurse/contracts';
import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { formatKg, formatNumber } from '../format';
import { say, spoken } from '../say';

export { useToken } from './training-hooks';

/** Formula labels in pt-BR, each result labeled and none replacing another (008/FR-008). */
export const formulaLabels: Record<string, string> = spoken({
  manual: 'Manual',
  'us-navy': 'Marinha dos EUA',
  deurenberg: 'Deurenberg',
  'jackson-pollock-3': 'Jackson-Pollock 3 pontos',
  'jackson-pollock-7': 'Jackson-Pollock 7 pontos',
});

/** The nutrition screens share this section nav. An inner page keeps its tab (029/FR-001). */
export function NutritionNav() {
  const { pathname } = useLocation();
  const items: readonly { href: string; label: string; id: string; inner?: string }[] = [
    { href: '/nutricao', label: say('Hoje'), id: 'hoje' },
    { href: '/nutricao/plano', label: say('Plano'), id: 'plano' },
    {
      href: '/nutricao/alimentos', label: say('Alimentos'), id: 'alimentos', inner: '/nutricao/receitas/',
    },
    {
      href: '/nutricao/dietas', label: say('Dietas'), id: 'dietas', inner: '/nutricao/dietas/',
    },
    { href: '/nutricao/evolucao', label: say('Evolução'), id: 'evolucao' },
    { href: '/nutricao/avaliacao', label: say('Avaliação'), id: 'avaliacao' },
    { href: '/nutricao/acessos', label: say('Acessos'), id: 'acessos' },
  ];
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = nav.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && tab) {
      row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
    }
  }, [pathname]);
  return (
    <nav ref={nav} aria-label={say('Nutrição')} className="slide-row relative -mx-4 flex gap-1 px-4 sm:mx-0 sm:flex-wrap sm:gap-2 sm:px-0">
      {items.map((item) => {
        const here = pathname === item.href;
        const inside = item.inner !== undefined && pathname.startsWith(item.inner);
        return (
          <Link
            key={item.href}
            to={item.href}
            data-testid={`nutrition-nav-${item.id}`}
            {...(here || inside ? { 'aria-current': here ? 'page' as const : true } : {})}
            className={here || inside
              ? 'shrink-0 rounded-lg bg-primary px-3 py-2.5 sm:py-2 text-sm font-medium text-primary-foreground'
              : 'shrink-0 rounded-lg px-3 py-2.5 sm:py-2 text-sm font-medium text-subtle hover:text-foreground'}
          >
            {say(item.label)}
          </Link>
        );
      })}
    </nav>
  );
}

/** One body-fat result row: the label, the percent, and the lean mass when shown. */
export function bodyFatRow(result: BodyFatResultView): string {
  const percent = `${formatNumber(result.percent)}%`;
  return result.leanMassKg === null
    ? percent
    : `${percent} · ${say('massa magra')} ${formatKg(result.leanMassKg)}`;
}

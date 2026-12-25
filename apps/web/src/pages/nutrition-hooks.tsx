import type { BodyFatResultView } from '@x-nurse/contracts';
import { Link, useLocation } from 'react-router';
import { formatKg, formatNumber } from '../format';

export { useToken } from './training-hooks';

/** Formula labels in pt-BR, each result labeled and none replacing another (008/FR-008). */
export const formulaLabels: Record<string, string> = {
  manual: 'Manual',
  'us-navy': 'Marinha dos EUA',
  deurenberg: 'Deurenberg',
  'jackson-pollock-3': 'Jackson-Pollock 3 pontos',
  'jackson-pollock-7': 'Jackson-Pollock 7 pontos',
};

/** The nutrition screens share this section nav. An inner page keeps its tab (029/FR-001). */
export function NutritionNav() {
  const { pathname } = useLocation();
  const items: readonly { href: string; label: string; id?: string; inner?: string }[] = [
    { href: '/nutricao', label: 'Hoje' },
    { href: '/nutricao/plano', label: 'Plano' },
    { href: '/nutricao/alimentos', label: 'Alimentos', inner: '/nutricao/receitas/' },
    {
      href: '/nutricao/dietas', label: 'Dietas', id: 'dietas', inner: '/nutricao/dietas/',
    },
    { href: '/nutricao/evolucao', label: 'Evolução', id: 'evolucao' },
    { href: '/nutricao/avaliacao', label: 'Avaliação', id: 'avaliacao' },
    { href: '/nutricao/acessos', label: 'Acessos', id: 'acessos' },
  ];
  return (
    <nav aria-label="Nutrição" className="flex flex-wrap gap-2">
      {items.map((item) => {
        const here = pathname === item.href;
        const inside = item.inner !== undefined && pathname.startsWith(item.inner);
        return (
          <Link
            key={item.href}
            to={item.href}
            data-testid={`nutrition-nav-${item.id ?? item.label.toLowerCase()}`}
            {...(here || inside ? { 'aria-current': here ? 'page' as const : true } : {})}
            className={here || inside
              ? 'rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground'
              : 'rounded-lg px-3 py-1.5 text-sm font-medium text-subtle hover:text-foreground'}
          >
            {item.label}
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
    : `${percent} · massa magra ${formatKg(result.leanMassKg)}`;
}

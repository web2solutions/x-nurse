import { flowText } from '@x-nurse/i18n';
import type { BodyFatResultView } from '@x-nurse/contracts';
import { Link, useLocation } from 'react-router';
import { formatKg, formatNumber } from '../format';

export { useToken } from './training-hooks';

/** The 008/FR-017 notice pair: what the numbers are, and what they are not. */
export const nutritionNotice = {
  label: flowText('pt', 'nutritionCalculationLabel'),
  notice: flowText('pt', 'nutritionCalculationNotice'),
};

/** Formula labels in pt-BR, each result labeled and none replacing another (008/FR-008). */
export const formulaLabels: Record<string, string> = {
  manual: 'Manual',
  'us-navy': 'Marinha dos EUA',
  deurenberg: 'Deurenberg',
  'jackson-pollock-3': 'Jackson-Pollock 3 pontos',
  'jackson-pollock-7': 'Jackson-Pollock 7 pontos',
};

/** The nutrition screens share this section nav. */
export function NutritionNav() {
  const { pathname } = useLocation();
  const items = [
    { href: '/nutricao', label: 'Hoje' },
    { href: '/nutricao/alimentos', label: 'Alimentos' },
    { href: '/nutricao/evolucao', label: 'Evolução', id: 'evolucao' },
    { href: '/nutricao/meta', label: 'Meta' },
    { href: '/nutricao/medidas', label: 'Medidas' },
    { href: '/nutricao/ajustes', label: 'Ajustes' },
  ];
  return (
    <nav aria-label="Nutrição" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.href}
          to={item.href}
          data-testid={`nutrition-nav-${item.id ?? item.label.toLowerCase()}`}
          className={pathname === item.href
            ? 'rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground'
            : 'rounded-lg px-3 py-1.5 text-sm font-medium text-subtle hover:text-foreground'}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** Missing-input names in pt-BR (008/AC-005.2). */
export const missingLabels: Record<string, string> = {
  biologicalSex: 'sexo biológico',
  dateOfBirth: 'data de nascimento',
  height: 'altura',
  weight: 'peso',
};

/** One body-fat result row: the label, the percent, and the lean mass when shown. */
export function bodyFatRow(result: BodyFatResultView): string {
  const percent = `${formatNumber(result.percent)}%`;
  return result.leanMassKg === null
    ? percent
    : `${percent} · massa magra ${formatKg(result.leanMassKg)}`;
}

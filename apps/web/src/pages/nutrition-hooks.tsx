import type { BodyFatResultView } from '@x-nurse/contracts';
import {
  CalendarDays, CookingPot, Eye, Salad, Target, TrendingDown, Utensils, type LucideIcon,
} from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { cn } from '@x-nurse/ui';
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

interface AreaTab {
  readonly href: string;
  readonly label: string;
  readonly id: string;
  readonly icon: LucideIcon;
  /** The addresses of the pages inside this tab start with it. */
  readonly inner?: string;
}

const measures = '/nutricao/avaliacao?parte=medidas';

const areaTabs: readonly AreaTab[] = [
  {
    href: '/nutricao', label: 'Agora', id: 'hoje', icon: Utensils,
  },
  {
    href: '/nutricao/plano', label: 'Semana', id: 'plano', icon: CalendarDays,
  },
  {
    href: '/nutricao/alimentos', label: 'Cozinha', id: 'alimentos', icon: CookingPot, inner: '/nutricao/receitas/',
  },
  {
    href: '/nutricao/dietas', label: 'Dietas', id: 'dietas', icon: Salad, inner: '/nutricao/dietas/',
  },
  {
    href: '/nutricao/evolucao', label: 'Resultado', id: 'evolucao', icon: TrendingDown, inner: measures,
  },
  {
    href: '/nutricao/avaliacao', label: 'Minha meta', id: 'avaliacao', icon: Target,
  },
  {
    href: '/nutricao/acessos', label: 'Quem vê', id: 'acessos', icon: Eye,
  },
];

/** The seven tabs of the area. An inner page keeps its tab, and a phone shows all (029/FR-001). */
export function NutritionNav() {
  const { pathname, search } = useLocation();
  const measuring = new URLSearchParams(search).get('parte') === 'medidas';
  const address = pathname === '/nutricao/avaliacao' && measuring ? measures : pathname;
  return (
    <nav aria-label={say('Nutrição')} className="-mx-3 flex justify-between sm:mx-0 sm:flex-wrap sm:justify-start sm:gap-2">
      {areaTabs.map(({
        href, label, id, icon: Icon, inner,
      }) => {
        const here = address === href;
        const inside = inner !== undefined && address.startsWith(inner);
        return (
          <Link
            key={href}
            to={href}
            data-testid={`nutrition-nav-${id}`}
            {...(here || inside ? { 'aria-current': here ? 'page' as const : true } : {})}
            className={cn(
              'flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-xs font-medium leading-tight max-sm:tracking-tight sm:flex-row sm:gap-2 sm:px-3 sm:text-sm',
              here || inside ? 'bg-primary text-primary-foreground' : 'text-subtle hover:text-foreground',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {say(label)}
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

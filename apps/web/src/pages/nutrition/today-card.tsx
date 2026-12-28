import { Link } from 'react-router';
import { Utensils } from 'lucide-react';
import {
  Card, CardContent, CardHeader, CardTitle, Progress, buttonVariants, cn,
} from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { macros } from './amounts';
import { macroNames } from './copy';
import { useNutritionDay } from './use-nutrition';
import { say } from '../../say';

/** The nutrition of today on the home screen of the app (014/T-012). */
export function NutritionTodayCard() {
  const { data: day, isError } = useNutritionDay(undefined);
  if (day === undefined) {
    return isError ? null : <Card className="min-h-40" aria-busy />;
  }
  const { consumed, target } = day;
  const whole = (value: number) => formatNumber(value, 0);
  const energy = target === null
    ? `${whole(consumed.calories)} kcal`
    : `${whole(consumed.calories)} ${say('de')} ${whole(target.calories)} kcal`;
  return (
    <Card data-testid="today-nutrition">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Utensils className="size-4 text-accent" aria-hidden />
          {say('Nutrição de hoje')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <p className="text-lg font-semibold tabular-nums">{energy}</p>
          {target === null ? null : (
            <Progress
              value={Math.min(100, (consumed.calories / target.calories) * 100)}
              label={energy}
            />
          )}
        </div>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {macros.map((macro) => (
            <div key={macro}>
              <dt className="truncate text-xs text-muted">{macroNames[macro]}</dt>
              <dd className="tabular-nums">
                {target === null ? `${whole(consumed[macro])} g` : `${whole(consumed[macro])}/${whole(target[macro])} g`}
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <Link to="/nutricao" className={buttonVariants({ size: 'sm' })}>{say('Registrar')}</Link>
          <Link to="/nutricao/evolucao" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>{say('Resultado')}</Link>
        </div>
      </CardContent>
    </Card>
  );
}

import type { ComponentProps } from 'react';
import type { Prop } from '@x-nurse/ui/scenes';
import { useSiteSay } from '../site-locale-provider';
import { PropStage } from './prop-stage';

/** An incomplete food stays in focus, without a plate of fabricated nutrient values. */
export function FoodStage({ prop, ...rest }: Omit<ComponentProps<typeof PropStage>, 'prop'> & {
  prop: Prop | null;
}) {
  const say = useSiteSay();
  return prop === null ? (
    <p className="grid min-h-40 place-items-center text-sm text-muted" data-testid="food-macros-missing">
      {say('Composição de macronutrientes não publicada.')}
    </p>
  ) : <PropStage prop={prop} {...rest} />;
}

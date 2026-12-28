import { useMemo } from 'react';
import type { PlateFood } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { PlateStage, type PlateItem } from '@x-nurse/ui/plate';
import { DishPlate, EnergyRing, type Ring } from '@x-nurse/ui/dish';
import { arrange } from './dish-data';
import { say } from '../../say';

/**
 * The dish in 3D: it turns with the finger, and a food that is touched rises (decision 0050).
 * The flat drawing takes its place without WebGL or with reduced motion.
 */
export function DishStage({
  foods, portions = null, ring, chosen = null, onChoose, className,
}: {
  foods: readonly PlateFood[];
  portions?: number | null;
  ring?: Ring | undefined;
  /** The name of the food that is up. */
  chosen?: string | null;
  onChoose?: (foodName: string | null) => void;
  className?: string;
}) {
  // The pages give a new list on each render; the scene must change only when the dish does,
  // so this text stands for the foods and the portions.
  const text = JSON.stringify([foods.map(({ foodName, category, grams }) => (
    [foodName, category, grams]
  )), portions]);
  const items = useMemo((): PlateItem[] => arrange(foods, portions).map(({
    key, drawing, x, y, size,
  }) => {
    const { foodName } = foods[Number(key.split('-')[0])]!;
    return {
      key: foodName, name: foodName, shape: drawing, x, y, size,
    };
  }), [text]);
  const at = items.findIndex(({ key }) => key === chosen);
  return (
    <div className={cn('relative', ring !== undefined && 'p-[6%]', className)}>
      {ring === undefined ? null : <EnergyRing ring={ring} />}
      <PlateStage
        items={items}
        label={foods.length === 0 ? say('Prato vazio') : `${say('Prato com ')}${foods.map(({ foodName }) => foodName).join(', ')}`}
        selected={at < 0 ? null : at}
        {...(onChoose === undefined ? {} : {
          onPick: (index: number | null) => onChoose(index === null ? null : items[index]!.key),
        })}
        poster={<DishPlate foods={foods} portions={portions} />}
      />
    </div>
  );
}

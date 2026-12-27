import type { CSSProperties } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@x-nurse/ui';
import { say } from '../../say';

/** The size of a plate, by drag, by touch, by the arrow keys, or by a step (029/FR-007). */
export function SizeSlider({
  size, least, most, step, text, stepName, testId, onSize,
}: {
  size: number;
  least: number;
  most: number;
  step: number;
  /** The size as it is read aloud. */
  text: string;
  stepName: string;
  testId: string;
  onSize: (size: number) => void;
}) {
  const move = (by: number) => onSize(
    Math.min(most, Math.max(least, Number((size + by).toFixed(2)))),
  );
  return (
    <div className="mx-auto flex max-w-md items-center gap-3">
      <Button variant="outline" size="icon" aria-label={`${say('Menos ')}${stepName}`} disabled={size <= least} onClick={() => move(-step)}><Minus /></Button>
      <input
        type="range"
        aria-label={say('Tamanho do prato')}
        aria-valuetext={text}
        className="size-slider h-11 min-w-0 flex-1 cursor-pointer"
        style={{ '--filled': `${((size - least) / (most - least)) * 100}%` } as CSSProperties}
        data-testid={testId}
        min={least}
        max={most}
        step={step}
        value={size}
        onChange={(event) => onSize(Number(event.target.value))}
      />
      <Button variant="outline" size="icon" aria-label={`${say('Mais ')}${stepName}`} disabled={size >= most} onClick={() => move(step)}><Plus /></Button>
    </div>
  );
}

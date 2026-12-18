import type { Muscle } from '@x-nurse/ui/scene-layout';
import backUrl from './muscle-back.png';
import frontUrl from './muscle-front.png';

const plateName: Record<Muscle, string> = {
  chest: 'pectoralis major',
  back: 'latissimus dorsi',
  shoulders: 'deltoideus',
  arms: 'biceps brachii',
  core: 'rectus abdominis',
  glutes: 'gluteus maximus',
  legs: 'quadriceps femoris',
};

const posterior = new Set<Muscle>(['back', 'glutes']);

/** The whole OpenStax figure, head to toe. An exercise with no catalog group has none. */
export function MusclePlate({
  muscle, label, size,
}: {
  muscle: Muscle | null;
  label: string;
  size: 'sheet' | 'row';
}) {
  if (!muscle) {
    return null;
  }
  const name = plateName[muscle];
  const sheet = size === 'sheet';
  return (
    <figure className={sheet ? 'flex w-full flex-col gap-2' : 'flex max-w-[9rem] flex-col gap-1'}>
      <figcaption className={sheet ? 'text-sm text-foreground' : 'text-xs text-foreground'}>
        {`${label} · ${name}`}
      </figcaption>
      <img
        src={posterior.has(muscle) ? backUrl : frontUrl}
        alt={name}
        className={sheet ? 'h-auto w-full' : 'h-24 w-auto max-w-full object-contain'}
      />
    </figure>
  );
}

/** The plate's source, once on a page rather than under every figure. */
export function PlateCredit() {
  return (
    <p className="text-xs text-subtle">OpenStax, Anatomy and Physiology, CC BY 4.0</p>
  );
}

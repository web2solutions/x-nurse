import { attachProgressPhoto } from '@x-nurse/domain';
import { outcomeCode } from './outcome';

export const progressScreen = 'progress' as const;

export const photoAngles = ['front', 'side', 'back'] as const;

export async function attachDayPhoto(
  weight: number,
  photo: string,
): Promise<{ weight: number; photo: string }> {
  const outcome = outcomeCode(await attachProgressPhoto(
    { weight, photo, nextWeight: weight + 5 },
    async () => undefined,
  ));
  return outcome.ok ?? { weight, photo: '' };
}

import { attachProgressPhoto } from '@x-nurse/domain';

export const progressScreen = 'progress' as const;

export const photoAngles = ['front', 'side', 'back'] as const;

export async function attachDayPhoto(
  weight: number,
  photo: string,
): Promise<{ weight: number; photo: string }> {
  const result = await attachProgressPhoto(
    { weight, photo, nextWeight: weight + 5 },
    async () => undefined,
  );
  if (result.status === 'rejected') {
    return { weight, photo: '' };
  }
  return result.value;
}

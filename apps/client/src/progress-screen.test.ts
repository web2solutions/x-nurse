import { describe, expect, it } from 'bun:test';
import { attachDayPhoto, photoAngles } from './progress-screen';

describe('progress', () => {
  it('keeps the saved weight when a photo is attached', async () => {
    expect(photoAngles).toEqual(['front', 'side', 'back']);
    expect(await attachDayPhoto(80, 'front.jpg')).toEqual({ weight: 80, photo: 'front.jpg' });
  });
});

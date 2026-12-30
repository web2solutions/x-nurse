/* eslint-disable import/no-relative-packages -- the script draws the source of the scene */
import BenchScene from '../../../packages/ui/src/components/UI/scenes/bench-scene.tsx';
import {
  benchSample, type BenchAct, type BenchAnchor, type Spot,
} from '../../../packages/ui/src/bench-layout.ts';

export type DrawnStill = { picture: string; spots: [BenchAnchor, Spot][] };

/** Draws one choice at rest in the colors of the page. The picture is empty when it cannot fit. */
async function draw(act: BenchAct, limit: number): Promise<DrawnStill> {
  const host = document.querySelector<HTMLElement>('#stage')!;
  let spots: [BenchAnchor, Spot][] = [];
  const scene = new BenchScene(host, benchSample, act, {
    onSpots: (found) => { spots = [...found]; },
    onLost: () => { throw new Error('the graphics context was lost'); },
  }, true);
  await document.fonts.ready;
  await new Promise((resolve) => { setTimeout(resolve, 600); });
  const canvas = host.querySelector('canvas')!;
  // The best quality whose bytes fit; base64 is a third longer than its bytes.
  const picture = [0.82, 0.74, 0.66, 0.58, 0.5]
    .map((quality) => canvas.toDataURL('image/webp', quality))
    .find((data) => data.length * 0.75 <= limit) ?? '';
  scene.dispose();
  return { picture, spots };
}

Object.assign(window, { drawStill: draw });

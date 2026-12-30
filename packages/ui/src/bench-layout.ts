import type { PlateShape } from './plate-layout';

/** What the visitor does with the objects of the home scene (005/FR-050). */
export const benchActs = ['eat', 'take', 'train'] as const;
export type BenchAct = (typeof benchActs)[number];

/** The objects of the scene that can carry a label. */
export const benchAnchors = {
  eat: ['main', 'side', 'egg'],
  take: ['vial', 'jar', 'blister'],
  train: ['bar', 'kettle', 'dumbbell'],
} as const satisfies Record<BenchAct, readonly string[]>;
export type BenchAnchor = (typeof benchAnchors)[BenchAct][number];

/** The places of the plate, each one with a food of its own. */
export const benchSeats = ['main', 'side', 'grain', 'egg', 'slice', 'fat'] as const;
export type BenchSeat = (typeof benchSeats)[number];

export type BenchSpec = {
  /** The food of each place. A place without a published food stays empty. */
  plate: Partial<Record<BenchSeat, PlateShape>>;
  /** The label of the vial: a published name, its chain length, and its catalog. */
  vial: readonly [name: string, note: string, catalog: string];
};

/** The scene the stills are drawn from: the plate that the complete seed serves. */
export const benchSample: BenchSpec = {
  plate: {
    main: 'salmon', side: 'broccoli', grain: 'rice', egg: 'egg', slice: 'tomato', fat: 'avocado',
  },
  vial: ['BPC-157', '15 aa', 'X-Coach'],
};

/** Width over height of the picture. The scene and its still keep it whole in any box. */
export const BENCH_FRAME = 1.25;

export type Spot = readonly [x: number, y: number];

/** Where a point of the camera falls inside the frame, from 0 to 1 on each side. */
export function frameSpot(x: number, y: number, aspect: number): Spot {
  const wide = Math.max(1, aspect / BENCH_FRAME);
  const tall = Math.max(1, BENCH_FRAME / aspect);
  return [0.5 + (x / 2) * wide, 0.5 - (y / 2) * tall];
}

/** How far the camera stands so the whole frame fits a box of this shape. */
export const frameDistance = (near: number, aspect: number): number => (
  near * Math.max(1, BENCH_FRAME / aspect)
);

/** The movement of an object that arrives: it lands a little past its place and settles. */
export function arrival(share: number): number {
  if (share >= 1) return 1;
  if (share <= 0) return 0;
  return 1 - (1 - share) ** 3 + Math.sin(share * Math.PI * 2.4) * 0.035 * (1 - share);
}

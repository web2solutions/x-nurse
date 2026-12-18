import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  blend, CYCLE_SECONDS, ease, figureShapes, FLOOR_Y, poseAt, reach, SEGMENT, skeleton,
  type Equipment, type Movement, type Pose,
} from './exercise-figure';
import { isMovementKey, movementKeys, movements } from './exercise-movements';

const still: Pose = {
  hip: [100, 100], trunk: 0, nearArm: [0, 0], farArm: [0, 0], nearLeg: [0, 0], farLeg: [0, 0],
};
const raised: Pose = { ...still, nearArm: [180, 180], trunk: 30 };

const close = (a: readonly number[], b: readonly number[]) => {
  a.forEach((value, index) => { expect(value).toBeCloseTo(b[index] ?? Number.NaN, 6); });
};

describe('exercise figure (016/FR-002)', () => {
  it('reaches straight down at 0 and forward at 90, and mirrors', () => {
    close(reach([0, 0], 0, 10), [0, 10]);
    close(reach([0, 0], 90, 10), [10, 0]);
    close(reach([0, 0], 90, 10, -1), [-10, 0]);
  });

  it('places a standing skeleton with its shoulders one trunk above the hip', () => {
    const body = skeleton(still, 'side');
    close(body.shoulder, [100, 100 - SEGMENT.trunk]);
    close(body.near.ankle, [100, 100 + SEGMENT.thigh + SEGMENT.shin]);
    expect(body.head[1]).toBeLessThan(body.shoulder[1]);
  });

  it('lifts a body that would sink below the floor', () => {
    const lying: Pose = {
      ...still, hip: [100, 195], trunk: -90, nearLeg: [90, 90], farLeg: [90, 90],
    };
    const body = skeleton(lying, 'side');
    expect(Math.max(body.near.hand[1], body.hip[1], body.near.toe[1])).toBeCloseTo(FLOOR_Y, 6);
  });

  it('opens the two sides away from the middle in front view', () => {
    const body = skeleton(still, 'front');
    expect(body.near.shoulder[0]).toBeGreaterThan(100);
    expect(body.far.shoulder[0]).toBeLessThan(100);
    expect(body.near.hip[0] - 100).toBeCloseTo(100 - body.far.hip[0], 6);
  });

  it('blends angles and joints linearly and clamps the easing', () => {
    const half = blend(still, raised, 0.5);
    expect(half.trunk).toBe(15);
    expect(half.nearArm).toEqual([90, 90]);
    expect(ease(-1)).toBe(0);
    expect(ease(2)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5, 6);
  });

  it('loops through the poses and back, in either direction of time', () => {
    const movement: Movement = { view: 'side', poses: [still, raised] };
    expect(poseAt(movement, 0).trunk).toBe(0);
    expect(poseAt(movement, CYCLE_SECONDS / 2).trunk).toBe(30);
    expect(poseAt(movement, CYCLE_SECONDS).trunk).toBe(0);
    expect(poseAt(movement, -CYCLE_SECONDS / 2).trunk).toBe(30);
    expect(poseAt({ view: 'side', poses: [still] }, 5)).toBe(still);
    expect(() => poseAt({ view: 'side', poses: [] }, 0)).toThrow();
  });

  it('goes 1, 2, 3, 2 for three poses', () => {
    const third: Pose = { ...still, trunk: 60 };
    const movement: Movement = { view: 'side', poses: [still, raised, third] };
    const quarter = CYCLE_SECONDS / 4;
    const trunks = [0, 1, 2, 3].map((step) => poseAt(movement, step * quarter).trunk);
    expect(trunks).toEqual([0, 30, 60, 30]);
  });

  it('draws floor and body for every equipment and load place', () => {
    const kinds: Equipment[] = ['barbell', 'dumbbell', 'kettlebell', 'cable', 'band', 'machine', 'bodyweight', 'plate'];
    const movement: Movement = {
      view: 'side',
      poses: [still],
      anchor: [20, 20],
      props: [
        {
          kind: 'bench', x: 10, y: 150, width: 60, tilt: 20,
        }, {
          kind: 'box', x: 10, y: 160, width: 20, height: 24,
        },
        {
          kind: 'bar', x1: 10, x2: 60, y: 10,
        }, { kind: 'mat', x: 10, width: 80 }, { kind: 'anchor', x: 5, y: 5 },
      ],
    };
    kinds.forEach((equipment) => {
      (['hands', 'back', 'front', 'hips', 'none'] as const).forEach((load) => {
        const shapes = figureShapes(movement, still, equipment, load);
        expect(shapes.some((shape) => shape.tone === 'floor')).toBe(true);
        expect(shapes.some((shape) => shape.tone === 'body')).toBe(true);
        if (load === 'none' || equipment === 'bodyweight') {
          expect(shapes.some((shape) => shape.tone === 'load')).toBe(false);
        }
      });
    });
  });
});

describe('movement library (016/FR-002)', () => {
  it('has at least two poses for every movement and never sinks below the floor line', () => {
    expect(movementKeys.length).toBeGreaterThanOrEqual(80);
    movementKeys.forEach((key) => {
      const movement = movements[key];
      expect(movement.poses.length).toBeGreaterThanOrEqual(2);
      movement.poses.forEach((pose) => {
        const body = skeleton(pose, movement.view);
        const points = [
          body.head, body.shoulder, body.hip, body.near.hand, body.near.toe, body.far.toe,
        ];
        points.forEach(([x, y]) => {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
          expect(y).toBeLessThanOrEqual(FLOOR_Y + 1e-9);
        });
      });
    });
  });

  it('recognizes its own keys only', () => {
    expect(isMovementKey('squat')).toBe(true);
    expect(isMovementKey('toString')).toBe(false);
    expect(isMovementKey('unknown-move')).toBe(false);
  });
});

describe('catalog drawings (016/FR-001, FR-002)', () => {
  it('has a drawing for every exercise in the catalog', () => {
    const file = new URL('../../adapters/data/exercises.json', import.meta.url);
    const { exercises } = JSON.parse(readFileSync(file, 'utf8')) as { exercises: { movement: string }[] };
    const missing = exercises.filter(({ movement }) => !isMovementKey(movement));
    expect(missing).toEqual([]);
    expect(new Set(exercises.map(({ movement }) => movement))).toEqual(new Set(movementKeys));
  });
});

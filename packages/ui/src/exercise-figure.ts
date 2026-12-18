/**
 * The exercise figure (016/FR-002): an original drawing of a person, made from joint angles.
 * A pose is a set of angles; a movement is two or three poses the drawing moves between.
 * Every angle is absolute, in degrees, 0 pointing straight down and 90 pointing the way the
 * figure faces (side view) or away from the middle of the body (front view).
 */

export type View = 'side' | 'front';

/** Upper and lower segment of a limb, each an absolute angle. */
export type Limb = readonly [upper: number, lower: number];

export type Pose = {
  /** Hip joint on a 200 by 200 canvas, y down. */
  hip: readonly [x: number, y: number];
  /** Trunk from the hip to the shoulders: 0 upright, 90 leaning forward flat, -90 lying back. */
  trunk: number;
  /** Arms and legs; the near side is drawn on top. In front view the far side is the left. */
  nearArm: Limb;
  farArm: Limb;
  nearLeg: Limb;
  farLeg: Limb;
};

export type Equipment =
  | 'barbell' | 'dumbbell' | 'kettlebell' | 'cable' | 'band' | 'machine' | 'bodyweight' | 'plate';

/** Fixed things in the scene that the figure uses. Coordinates on the same canvas. */
export type SceneProp =
  | { kind: 'bench'; x: number; y: number; width: number; tilt?: number }
  | { kind: 'box'; x: number; y: number; width: number; height: number }
  | { kind: 'bar'; x1: number; x2: number; y: number }
  | { kind: 'mat'; x: number; width: number }
  | { kind: 'anchor'; x: number; y: number };

export type Movement = {
  view: View;
  /** Two or three key poses; the drawing goes through them and back. */
  poses: readonly Pose[];
  /** Where a cable or a band is fixed, when the equipment uses one. */
  anchor?: readonly [x: number, y: number];
  props?: readonly SceneProp[];
  /** Whether the hands hold the load; false for movements where it rests on the body. */
  holds?: boolean;
};

export const SEGMENT = {
  trunk: 50, neck: 7, head: 9, upperArm: 29, forearm: 27, thigh: 39, shin: 38, foot: 11,
} as const;

export const FLOOR_Y = 184;

export type Point = readonly [x: number, y: number];

/** The joints of one side of the body. */
export type Side = {
  elbow: Point; hand: Point; knee: Point; ankle: Point; toe: Point; hip: Point; shoulder: Point;
};

export type Skeleton = {
  hip: Point;
  shoulder: Point;
  head: Point;
  near: Side;
  far: Side;
};

const RAD = Math.PI / 180;

/** The end of a segment of a given length leaving a point at an absolute angle. */
export function reach(from: Point, angle: number, length: number, mirror = 1): Point {
  const radians = angle * RAD;
  return [from[0] + mirror * Math.sin(radians) * length, from[1] + Math.cos(radians) * length];
}

/** Lifts a body that would sink below the floor, so hands and feet rest on it instead. */
function grounded(body: Skeleton): Skeleton {
  const joints = (side: Side) => Object.values(side);
  const lowest = Math.max(
    body.head[1],
    body.shoulder[1],
    body.hip[1],
    ...joints(body.near).map(([, y]) => y),
    ...joints(body.far).map(([, y]) => y),
  );
  const lift = lowest - FLOOR_Y;
  if (lift <= 0) return body;
  const up = ([x, y]: Point): Point => [x, y - lift];
  const side = (part: Side) => Object.fromEntries(
    Object.entries(part).map(([name, point]) => [name, up(point)]),
  ) as Side;
  return {
    hip: up(body.hip),
    shoulder: up(body.shoulder),
    head: up(body.head),
    near: side(body.near),
    far: side(body.far),
  };
}

/** Places every joint of a pose. In front view the two sides open away from the middle. */
export function skeleton(pose: Pose, view: View): Skeleton {
  const { hip } = pose;
  // The trunk points up from the hip, so it uses the angle turned half a circle.
  const shoulder = reach(hip, 180 - pose.trunk, SEGMENT.trunk);
  const neckEnd = reach(shoulder, 180 - pose.trunk, SEGMENT.neck);
  const head = reach(neckEnd, 180 - pose.trunk, SEGMENT.head);
  const width = view === 'front' ? 1 : 0;
  const side = (mirror: number, arm: Limb, leg: Limb) => {
    const sideShoulder: Point = [shoulder[0] + mirror * width * 13, shoulder[1]];
    const sideHip: Point = [hip[0] + mirror * width * 8, hip[1]];
    const turn = view === 'front' ? mirror : 1;
    const elbow = reach(sideShoulder, arm[0], SEGMENT.upperArm, turn);
    const hand = reach(elbow, arm[1], SEGMENT.forearm, turn);
    const knee = reach(sideHip, leg[0], SEGMENT.thigh, turn);
    const ankle = reach(knee, leg[1], SEGMENT.shin, turn);
    // The foot stays flat while the shin is near upright, and turns with a lifted leg.
    const toe: Point = view === 'front'
      ? [ankle[0] + mirror * 5, ankle[1] + 2]
      : reach(ankle, Math.abs(leg[1]) < 50 ? 90 : leg[1] + 90, SEGMENT.foot);
    return {
      elbow, hand, knee, ankle, toe, hip: sideHip, shoulder: sideShoulder,
    };
  };
  return grounded({
    hip,
    shoulder,
    head,
    near: side(1, pose.nearArm, pose.nearLeg),
    far: side(-1, pose.farArm, pose.farLeg),
  });
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixLimb = (a: Limb, b: Limb, t: number): Limb => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

/** A pose between two poses; t from 0 (the first) to 1 (the second). */
export function blend(a: Pose, b: Pose, t: number): Pose {
  const share = Math.min(Math.max(t, 0), 1);
  return {
    hip: [mix(a.hip[0], b.hip[0], share), mix(a.hip[1], b.hip[1], share)],
    trunk: mix(a.trunk, b.trunk, share),
    nearArm: mixLimb(a.nearArm, b.nearArm, share),
    farArm: mixLimb(a.farArm, b.farArm, share),
    nearLeg: mixLimb(a.nearLeg, b.nearLeg, share),
    farLeg: mixLimb(a.farLeg, b.farLeg, share),
  };
}

/** Smooth start and stop, so a repetition looks controlled. */
export const ease = (t: number): number => (
  (1 - Math.cos(Math.PI * Math.min(Math.max(t, 0), 1))) / 2
);

/** Seconds for one full repetition, out and back. */
export const CYCLE_SECONDS = 2.8;

/**
 * The pose at a moment of the loop. The poses are visited in order and then in reverse, so a
 * movement of three poses goes 1, 2, 3, 2, 1. Each leg of the trip takes the same time.
 */
export function poseAt(movement: Movement, seconds: number): Pose {
  const { poses } = movement;
  const first = poses[0];
  if (first === undefined) throw new Error('A movement needs at least one pose.');
  if (poses.length === 1) return first;
  const route = [...poses, ...poses.slice(1, -1).reverse()];
  const phase = (((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS) / CYCLE_SECONDS;
  const position = phase * route.length;
  const index = Math.floor(position) % route.length;
  const from = route[index] ?? first;
  const to = route[(index + 1) % route.length] ?? first;
  return blend(from, to, ease(position - Math.floor(position)));
}

/** Where the load sits when the hands do not hold it. */
export type LoadPlace = 'hands' | 'back' | 'front' | 'hips' | 'none';

/** One thing to draw. `tone` picks a color from the theme; the drawing has no fixed color. */
export type Shape =
  | { kind: 'path'; points: readonly Point[]; width: number; tone: Tone }
  | { kind: 'circle'; at: Point; r: number; tone: Tone; fill: boolean }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; tone: Tone; rotate?: number }
  | { kind: 'line'; from: Point; to: Point; width: number; tone: Tone; dashed?: boolean };

export type Tone = 'body' | 'body-far' | 'load' | 'equipment' | 'floor';

const limbPath = (side: Side, tone: Tone, width: number): Shape[] => [
  {
    kind: 'path', points: [side.hip, side.knee, side.ankle, side.toe], width: width + 2, tone,
  },
  {
    kind: 'path', points: [side.shoulder, side.elbow, side.hand], width, tone,
  },
];

function propShapes(prop: SceneProp): Shape[] {
  if (prop.kind === 'bench') {
    const tilt = prop.tilt ?? 0;
    return [
      {
        kind: 'rect', x: prop.x, y: prop.y, width: prop.width, height: 6, tone: 'equipment', rotate: tilt,
      },
      {
        kind: 'line', from: [prop.x + 8, prop.y + 6], to: [prop.x + 8, FLOOR_Y], width: 3, tone: 'equipment',
      },
      {
        kind: 'line', from: [prop.x + prop.width - 8, prop.y + 6], to: [prop.x + prop.width - 8, FLOOR_Y], width: 3, tone: 'equipment',
      },
    ];
  }
  if (prop.kind === 'box') {
    return [{
      kind: 'rect', x: prop.x, y: prop.y, width: prop.width, height: prop.height, tone: 'equipment',
    }];
  }
  if (prop.kind === 'bar') {
    return [{
      kind: 'line', from: [prop.x1, prop.y], to: [prop.x2, prop.y], width: 4, tone: 'equipment',
    }];
  }
  if (prop.kind === 'mat') {
    return [{
      kind: 'rect', x: prop.x, y: FLOOR_Y - 3, width: prop.width, height: 3, tone: 'equipment',
    }];
  }
  return [{
    kind: 'line', from: [prop.x, prop.y], to: [prop.x, FLOOR_Y], width: 4, tone: 'equipment',
  }];
}

function loadShapes(equipment: Equipment, at: Point, view: View, pair: Point | null): Shape[] {
  if (equipment === 'barbell') {
    if (view === 'front' && pair !== null) {
      const left: Point = [Math.min(at[0], pair[0]) - 22, (at[1] + pair[1]) / 2];
      const right: Point = [Math.max(at[0], pair[0]) + 22, (at[1] + pair[1]) / 2];
      return [
        {
          kind: 'line', from: left, to: right, width: 3, tone: 'load',
        },
        {
          kind: 'rect', x: left[0] - 3, y: left[1] - 12, width: 6, height: 24, tone: 'load',
        },
        {
          kind: 'rect', x: right[0] - 3, y: right[1] - 12, width: 6, height: 24, tone: 'load',
        },
      ];
    }
    return [{
      kind: 'circle', at, r: 14, tone: 'load', fill: true,
    }];
  }
  if (equipment === 'dumbbell') {
    const one = (point: Point): Shape[] => (view === 'front'
      ? [{
        kind: 'rect', x: point[0] - 7, y: point[1] - 3, width: 14, height: 6, tone: 'load',
      }]
      : [{
        kind: 'circle', at: point, r: 6, tone: 'load', fill: true,
      }]);
    return pair === null ? one(at) : [...one(at), ...one(pair)];
  }
  if (equipment === 'kettlebell') {
    return [
      {
        kind: 'circle', at: [at[0], at[1] + 9], r: 8, tone: 'load', fill: true,
      },
      {
        kind: 'circle', at: [at[0], at[1] + 1], r: 4, tone: 'load', fill: false,
      },
    ];
  }
  if (equipment === 'plate') {
    return [{
      kind: 'circle', at, r: 11, tone: 'load', fill: false,
    }];
  }
  return [];
}

/**
 * Everything to draw for a pose: the floor, the props, the far limbs, the trunk and head, the
 * near limbs, and the load. Cables and bands run from the anchor to the hands.
 */
export function figureShapes(
  movement: Movement,
  pose: Pose,
  equipment: Equipment,
  load: LoadPlace = 'hands',
): Shape[] {
  const bones = skeleton(pose, movement.view);
  const shapes: Shape[] = [{
    kind: 'line', from: [8, FLOOR_Y + 2], to: [192, FLOOR_Y + 2], width: 2, tone: 'floor',
  }];
  (movement.props ?? []).forEach((prop) => { shapes.push(...propShapes(prop)); });
  const { anchor } = movement;
  if (anchor !== undefined && (equipment === 'cable' || equipment === 'band' || equipment === 'machine')) {
    const hands = movement.view === 'front' ? [bones.near.hand, bones.far.hand] : [bones.near.hand];
    hands.forEach((hand) => {
      shapes.push({
        kind: 'line',
        from: anchor,
        to: hand,
        width: equipment === 'machine' ? 5 : 2,
        tone: 'equipment',
        dashed: equipment === 'band',
      });
    });
    if (equipment !== 'band') {
      shapes.push({
        kind: 'circle', at: anchor, r: 5, tone: 'equipment', fill: true,
      });
    }
  }
  shapes.push(...limbPath(bones.far, 'body-far', 7));
  shapes.push({
    kind: 'path', points: [bones.hip, bones.shoulder], width: 13, tone: 'body',
  });
  shapes.push({
    kind: 'circle', at: bones.head, r: SEGMENT.head, tone: 'body', fill: true,
  });
  shapes.push(...limbPath(bones.near, 'body', 7));
  const placed: Record<Exclude<LoadPlace, 'hands' | 'none'>, Point> = {
    back: bones.shoulder,
    front: reach(bones.shoulder, 90 + pose.trunk, 6),
    hips: [bones.hip[0], bones.hip[1] - 9],
  };
  if (load === 'hands') {
    const pair = movement.view === 'front' || equipment === 'dumbbell' ? bones.far.hand : null;
    shapes.push(...loadShapes(equipment, bones.near.hand, movement.view, pair));
  } else if (load !== 'none') {
    shapes.push(...loadShapes(equipment, placed[load], movement.view, null));
  }
  return shapes;
}

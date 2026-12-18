import {
  FLOOR_Y, SEGMENT, type Limb, type Movement, type Pose, type SceneProp,
} from './exercise-figure';

/**
 * The movement library (016/FR-002). Each entry is a drawing of how a movement looks, kept as
 * joint angles so one small renderer draws every exercise. Exercises name a movement and an
 * equipment; several exercises share a movement and differ by what the hands hold.
 */

const ANKLE_Y = FLOOR_Y - 2;
const RAD = Math.PI / 180;

/** The hip that puts the ankle on the floor at x for the given thigh and shin angles. */
type Spot = readonly [x: number, y: number];

function onFeet(x: number, thigh: number, shin: number, floor = ANKLE_Y): Spot {
  const dx = Math.sin(thigh * RAD) * SEGMENT.thigh + Math.sin(shin * RAD) * SEGMENT.shin;
  const dy = Math.cos(thigh * RAD) * SEGMENT.thigh + Math.cos(shin * RAD) * SEGMENT.shin;
  return [x - dx, floor - dy];
}

type Parts = {
  hip: readonly [number, number]; trunk: number; arm: Limb; leg: Limb; farArm?: Limb; farLeg?: Limb;
};

const pose = ({
  hip, trunk, arm, leg, farArm, farLeg,
}: Parts): Pose => ({
  hip, trunk, nearArm: arm, farArm: farArm ?? arm, nearLeg: leg, farLeg: farLeg ?? leg,
});

/** Standing on both feet at x with straight legs. */
const standing = (x: number, trunk: number, arm: Limb, leg: Limb = [0, 0]): Pose => pose({
  hip: onFeet(x, leg[0], leg[1]), trunk, arm, leg,
});

const side = (poses: Pose[], extra: Partial<Movement> = {}): Movement => ({ view: 'side', poses, ...extra });
const front = (poses: Pose[], extra: Partial<Movement> = {}): Movement => ({ view: 'front', poses, ...extra });

const flatBench: SceneProp = {
  kind: 'bench', x: 40, y: 150, width: 100,
};
const seat: SceneProp = {
  kind: 'box', x: 62, y: 142, width: 40, height: 42,
};
const lowBox: SceneProp = {
  kind: 'box', x: 126, y: 150, width: 40, height: 34,
};
const mat: SceneProp = { kind: 'mat', x: 20, width: 160 };
const highBar: SceneProp = {
  kind: 'bar', x1: 50, x2: 150, y: 22,
};

// Lying on a flat bench, feet on the floor.
const supine = (arm: Limb): Pose => pose({
  hip: [122, 144], trunk: -90, arm, leg: [80, -25],
});
const inclined = (arm: Limb): Pose => pose({
  hip: [118, 140], trunk: -55, arm, leg: [85, -20],
});
const seated = (arm: Limb, trunk = 0): Pose => pose({
  hip: [84, 138], trunk, arm, leg: [90, 0],
});
const plankLine = (shoulderHeight: number) => {
  const tilt = Math.asin(shoulderHeight / (SEGMENT.trunk + SEGMENT.thigh + SEGMENT.shin)) / RAD;
  const legs = -(90 - tilt);
  const ankle: readonly [number, number] = [48, ANKLE_Y];
  const hip: readonly [number, number] = [
    ankle[0] - Math.sin(legs * RAD) * (SEGMENT.thigh + SEGMENT.shin),
    ankle[1] - Math.cos(legs * RAD) * (SEGMENT.thigh + SEGMENT.shin),
  ];
  return { hip, trunk: 90 - tilt, leg: [legs, legs] as Limb };
};

export const movements = {
  // Chest and pushing.
  'bench-press': side([supine([180, 180]), supine([60, 178])], { props: [flatBench] }),
  'incline-press': side([inclined([172, 172]), inclined([70, 172])], {
    props: [{
      kind: 'bench', x: 70, y: 142, width: 64, tilt: -32,
    }],
  }),
  'decline-press': side([pose({
    hip: [96, 140], trunk: -110, arm: [178, 178], leg: [60, -60],
  }), pose({
    hip: [96, 140], trunk: -110, arm: [50, 178], leg: [60, -60],
  })], {
    props: [{
      kind: 'bench', x: 40, y: 148, width: 96, tilt: 14,
    }],
  }),
  'push-up': side([pose({ ...plankLine(56), arm: [0, 0] }), pose({ ...plankLine(30), arm: [-60, 46] })]),
  dip: side([pose({
    hip: [100, 110], trunk: 4, arm: [0, 0], leg: [20, -60],
  }), pose({
    hip: [100, 128], trunk: 18, arm: [-70, 28], leg: [20, -60],
  })], {
    props: [{
      kind: 'bar', x1: 82, x2: 128, y: 118,
    }],
  }),
  'chest-fly': side([supine([180, 180]), supine([20, 60])], { props: [flatBench] }),
  'cable-crossover': front([standing(100, 0, [115, 105]), standing(100, 6, [25, -15])], { anchor: [30, 40] }),
  'pec-deck': side([seated([95, 150]), seated([92, 95])], { props: [seat], anchor: [150, 70] }),

  // Back and pulling.
  'pull-up': front([pose({
    hip: [100, 126], trunk: 0, arm: [168, 172], leg: [5, -70],
  }), pose({
    hip: [100, 82], trunk: 0, arm: [60, 170], leg: [5, -70],
  })], { props: [highBar] }),
  'chin-up': side([pose({
    hip: [96, 126], trunk: -4, arm: [176, 178], leg: [8, -70],
  }), pose({
    hip: [96, 84], trunk: -8, arm: [10, 160], leg: [8, -70],
  })], { props: [highBar] }),
  'lat-pulldown': side([seated([175, 180], -6), seated([-25, 165], -14)], { props: [seat], anchor: [96, 14] }),
  'bent-over-row': side([standing(110, 70, [0, 0], [20, -5]), standing(110, 70, [-55, 20], [20, -5])]),
  'one-arm-row': side([pose({
    hip: [70, 118], trunk: 80, arm: [0, 0], leg: [0, 0], farArm: [0, 0], farLeg: [10, 0],
  }), pose({
    hip: [70, 118], trunk: 80, arm: [-70, 10], leg: [0, 0], farArm: [0, 0], farLeg: [10, 0],
  })], {
    props: [{
      kind: 'bench', x: 96, y: 128, width: 70,
    }],
  }),
  'seated-row': side([pose({
    hip: [70, 170], trunk: 18, arm: [92, 92], leg: [80, 95],
  }), pose({
    hip: [70, 170], trunk: -6, arm: [-30, 85], leg: [80, 95],
  })], { anchor: [180, 160] }),
  deadlift: side([standing(104, 62, [2, 2], [45, -20]), standing(104, 0, [-4, -4])]),
  'romanian-deadlift': side([standing(104, 4, [0, 0], [8, 4]), standing(104, 78, [12, 4], [18, 4])]),
  'good-morning': side([standing(104, 0, [-50, 160]), standing(104, 80, [-120, 80], [12, 4])]),
  'back-extension': side([pose({
    hip: [100, 120], trunk: 95, arm: [140, 30], leg: [-80, -84],
  }), pose({
    hip: [100, 120], trunk: 30, arm: [-60, 150], leg: [-80, -84],
  })], {
    props: [{
      kind: 'box', x: 84, y: 124, width: 30, height: 60,
    }],
  }),
  'face-pull': side([standing(90, -4, [90, 90]), standing(90, -6, [70, 160])], { anchor: [180, 60] }),
  shrug: front([standing(100, 0, [4, 4]), pose({
    hip: [100, 99], trunk: 0, arm: [4, 4], leg: [0, 0],
  })]),
  pullover: side([supine([200, 200]), supine([160, 160])], { props: [flatBench] }),
  'inverted-row': side([pose({
    hip: [100, 146], trunk: -78, arm: [162, 162], leg: [-100, -100],
  }), pose({
    hip: [100, 130], trunk: -78, arm: [110, 175], leg: [-100, -100],
  })], {
    props: [{
      kind: 'bar', x1: 30, x2: 90, y: 96,
    }],
  }),

  // Shoulders.
  'overhead-press': side([standing(100, 0, [-20, 170]), standing(100, -4, [178, 178])]),
  'seated-press': side([seated([-25, 172], -4), seated([178, 178], -4)], { props: [seat] }),
  'lateral-raise': front([standing(100, 0, [8, 8]), standing(100, 0, [88, 88])]),
  'front-raise': side([standing(100, 0, [4, 4]), standing(100, -4, [92, 92])]),
  'rear-delt-fly': side([standing(104, 70, [4, 4], [22, -4]), standing(104, 70, [-80, -80], [22, -4])]),
  'upright-row': side([standing(100, 0, [10, 10]), standing(100, 0, [-120, 40])]),
  'arnold-press': front([standing(100, 0, [10, 170]), standing(100, 0, [150, 175])]),

  // Arms.
  'biceps-curl': side([standing(100, 0, [2, 2]), standing(100, 0, [6, 150])]),
  'hammer-curl': side([standing(100, 0, [0, 0]), standing(100, 0, [4, 140])]),
  'preacher-curl': side([seated([45, 85]), seated([40, 170])], {
    props: [seat, {
      kind: 'box', x: 104, y: 112, width: 22, height: 30,
    }],
  }),
  'triceps-pushdown': side([standing(96, 6, [6, 120]), standing(96, 6, [6, 6])], { anchor: [118, 18] }),
  'overhead-triceps': side([standing(100, 0, [175, 10]), standing(100, 0, [175, 178])]),
  'skull-crusher': side([supine([178, 178]), supine([200, 285])], { props: [flatBench] }),
  'bench-dip': side([pose({
    hip: [70, 140], trunk: 0, arm: [-12, -12], leg: [80, 70],
  }), pose({
    hip: [70, 160], trunk: 6, arm: [-85, -10], leg: [80, 70],
  })], {
    props: [{
      kind: 'bench', x: 20, y: 140, width: 56,
    }],
  }),
  'triceps-kickback': side([standing(104, 70, [-60, 30], [22, -4]), standing(104, 70, [-70, -95], [22, -4])]),

  // Legs and hips.
  squat: side([standing(108, 8, [-45, 160]), standing(108, 42, [-30, 150], [82, -32])]),
  'front-squat': side([standing(108, 2, [85, 170]), standing(108, 22, [80, 175], [86, -34])]),
  'goblet-squat': side([standing(108, 2, [20, 160]), standing(108, 24, [10, 170], [86, -34])]),
  'leg-press': side([pose({
    hip: [70, 150], trunk: -60, arm: [20, 20], leg: [160, 70],
  }), pose({
    hip: [70, 150], trunk: -60, arm: [20, 20], leg: [122, 120],
  })], {
    props: [{
      kind: 'bench', x: 30, y: 154, width: 70, tilt: -30,
    }],
  }),
  lunge: side([standing(110, 0, [0, 0], [0, 0]), pose({
    hip: [100, 136], trunk: 4, arm: [0, 0], leg: [80, -6], farLeg: [-30, -86],
  })]),
  'split-squat': side([pose({
    hip: [100, 112], trunk: 4, arm: [0, 0], leg: [25, -12], farLeg: [-18, -40],
  }), pose({
    hip: [100, 136], trunk: 4, arm: [0, 0], leg: [80, -6], farLeg: [-30, -86],
  })]),
  'bulgarian-split-squat': side([pose({
    hip: [96, 110], trunk: 6, arm: [0, 0], leg: [20, -10], farLeg: [-30, -100],
  }), pose({
    hip: [96, 132], trunk: 14, arm: [0, 0], leg: [76, -20], farLeg: [-48, -110],
  })], {
    props: [{
      kind: 'bench', x: 20, y: 140, width: 44,
    }],
  }),
  'step-up': side([pose({
    hip: [115, 103], trunk: 6, arm: [0, 0], leg: [70, -10], farLeg: [0, 0],
  }), pose({
    hip: onFeet(148, 0, 0, 148), trunk: 2, arm: [0, 0], leg: [0, 0], farLeg: [-10, -40],
  })], { props: [lowBox] }),
  'leg-extension': side([seated([10, 10]), pose({
    hip: [84, 138], trunk: 0, arm: [10, 10], leg: [90, 90],
  })], { props: [seat] }),
  'leg-curl': side([pose({
    hip: [110, 150], trunk: -90, arm: [180, 180], leg: [90, 90],
  }), pose({
    hip: [110, 150], trunk: -90, arm: [180, 180], leg: [90, -170],
  })], {
    props: [{
      kind: 'bench', x: 50, y: 156, width: 110,
    }],
  }),
  'calf-raise': side([standing(100, 0, [0, 0]), pose({
    hip: [100, 97], trunk: 0, arm: [0, 0], leg: [0, 0],
  })], {
    props: [{
      kind: 'box', x: 88, y: 176, width: 30, height: 8,
    }],
  }),
  'hip-thrust': side([pose({
    hip: [100, 168], trunk: -70, arm: [90, 90], leg: [120, 20],
  }), pose({
    hip: [104, 142], trunk: -96, arm: [90, 90], leg: [96, 4],
  })], {
    props: [{
      kind: 'bench', x: 20, y: 140, width: 44,
    }],
  }),
  'glute-bridge': side([pose({
    hip: [110, 176], trunk: -90, arm: [90, 90], leg: [150, 30],
  }), pose({
    hip: [112, 152], trunk: -120, arm: [90, 90], leg: [110, 0],
  })], { props: [mat] }),
  'hip-abduction': front([standing(100, 0, [0, 0]), pose({
    hip: [100, 105], trunk: 0, arm: [0, 0], leg: [28, 28], farLeg: [0, 0],
  })]),
  'wall-sit': side([standing(110, 0, [0, 0], [88, 0]), standing(110, 0, [0, 0], [86, -2])], { props: [{ kind: 'anchor', x: 64, y: 40 }] }),
  'box-jump': side([standing(80, 30, [-40, -40], [60, -30]), pose({
    hip: [140, 100], trunk: 0, arm: [100, 120], leg: [70, -20],
  })], { props: [lowBox] }),

  // Core.
  plank: side(
    [pose({ ...plankLine(28), arm: [0, 90] }), pose({ ...plankLine(31), arm: [0, 90] })],
    { props: [mat] },
  ),
  'side-plank': side([pose({ ...plankLine(40), arm: [0, 90], farArm: [180, 180] }), pose({ ...plankLine(46), arm: [0, 90], farArm: [180, 180] })], { props: [mat] }),
  crunch: side([pose({
    hip: [110, 176], trunk: -90, arm: [150, 30], leg: [150, 30],
  }), pose({
    hip: [110, 176], trunk: -55, arm: [160, 40], leg: [150, 30],
  })], { props: [mat] }),
  'hanging-leg-raise': side([pose({
    hip: [100, 110], trunk: 0, arm: [180, 180], leg: [0, -25],
  }), pose({
    hip: [100, 110], trunk: -10, arm: [180, 180], leg: [95, 95],
  })], {
    props: [{
      kind: 'bar', x1: 70, x2: 130, y: 4,
    }],
  }),
  'lying-leg-raise': side([pose({
    hip: [110, 176], trunk: -90, arm: [90, 90], leg: [95, 95],
  }), pose({
    hip: [110, 176], trunk: -90, arm: [90, 90], leg: [175, 175],
  })], { props: [mat] }),
  'russian-twist': side([pose({
    hip: [100, 174], trunk: -40, arm: [70, 110], leg: [135, 60],
  }), pose({
    hip: [100, 174], trunk: -34, arm: [40, 120], leg: [135, 60],
  })], { props: [mat] }),
  'dead-bug': side([pose({
    hip: [110, 176], trunk: -90, arm: [180, 180], leg: [180, 90],
  }), pose({
    hip: [110, 176],
    trunk: -90,
    arm: [180, 180],
    leg: [180, 90],
    farArm: [270, 270],
    farLeg: [100, 100],
  })], { props: [mat] }),
  'bird-dog': side([pose({
    hip: [70, 140], trunk: 90, arm: [0, 0], leg: [0, -90],
  }), pose({
    hip: [70, 140], trunk: 90, arm: [0, 0], leg: [0, -90], farArm: [90, 90], farLeg: [-90, -90],
  })], { props: [mat] }),
  'mountain-climber': side([pose({
    ...plankLine(56), arm: [0, 0], leg: [-64, -64], farLeg: [40, -60],
  }), pose({
    ...plankLine(56), arm: [0, 0], leg: [40, -60], farLeg: [-64, -64],
  })]),
  'ab-wheel': side([pose({
    hip: [100, 150], trunk: 40, arm: [0, 0], leg: [0, -90],
  }), pose({
    hip: [100, 156], trunk: 74, arm: [160, 160], leg: [-30, -100],
  })], { props: [mat] }),
  'cable-crunch': side([pose({
    hip: [100, 140], trunk: 10, arm: [160, 20], leg: [0, -90],
  }), pose({
    hip: [100, 140], trunk: 70, arm: [120, 0], leg: [0, -90],
  })], { anchor: [110, 14] }),

  // Conditioning and carries.
  burpee: side([standing(100, 0, [0, 0]), pose({
    hip: [100, 156], trunk: 60, arm: [0, 0], leg: [90, -50],
  }), pose({ ...plankLine(56), arm: [0, 0] })]),
  'jumping-jack': front([standing(100, 0, [6, 6]), pose({
    hip: [100, 100], trunk: 0, arm: [160, 170], leg: [22, 22],
  })]),
  'kettlebell-swing': side([standing(104, 64, [-10, -10], [30, -10]), standing(104, -2, [92, 92])]),
  'jump-rope': front([standing(100, 0, [30, 50]), pose({
    hip: [100, 96], trunk: 0, arm: [30, 50], leg: [0, 0],
  })]),
  'high-knees': side([pose({
    hip: [100, 105], trunk: 0, arm: [-30, 60], leg: [90, 0], farLeg: [0, 0], farArm: [40, 120],
  }), pose({
    hip: [100, 105], trunk: 0, arm: [40, 120], leg: [0, 0], farLeg: [90, 0], farArm: [-30, 60],
  })]),
  'farmer-carry': side([pose({
    hip: [96, 105], trunk: 0, arm: [0, 0], leg: [18, 0], farLeg: [-18, 0],
  }), pose({
    hip: [104, 105], trunk: 0, arm: [0, 0], leg: [-18, 0], farLeg: [18, 0],
  })]),
  thruster: side([standing(108, 20, [70, 175], [82, -32]), standing(108, -2, [178, 178])]),
  'battle-rope': side([standing(104, 20, [60, 80], [30, -10]), standing(104, 20, [40, 120], [30, -10])], { anchor: [190, 176] }),
  'rowing-machine': side([pose({
    hip: [70, 170], trunk: 26, arm: [80, 90], leg: [120, 20],
  }), pose({
    hip: [100, 170], trunk: -20, arm: [-40, 80], leg: [90, 90],
  })], { anchor: [184, 150] }),

  // Mobility and posture.
  'cat-cow': side([pose({
    hip: [70, 136], trunk: 84, arm: [0, 0], leg: [0, -90],
  }), pose({
    hip: [70, 134], trunk: 98, arm: [0, 0], leg: [0, -90],
  })], { props: [mat] }),
  'hip-flexor-stretch': side([pose({
    hip: [94, 140], trunk: 0, arm: [0, 0], leg: [70, 0], farLeg: [-30, -90],
  }), pose({
    hip: [106, 142], trunk: -6, arm: [180, 180], leg: [80, -10], farLeg: [-45, -90],
  })], { props: [mat] }),
  'hamstring-stretch': side([pose({
    hip: [70, 174], trunk: 0, arm: [90, 90], leg: [90, 90],
  }), pose({
    hip: [70, 174], trunk: 60, arm: [100, 100], leg: [90, 90],
  })], { props: [mat] }),
  'thoracic-rotation': side([pose({
    hip: [70, 140], trunk: 90, arm: [0, 0], leg: [0, -90],
  }), pose({
    hip: [70, 140], trunk: 90, arm: [0, 0], leg: [0, -90], farArm: [180, 180],
  })], { props: [mat] }),
  'childs-pose': side([pose({
    hip: [70, 160], trunk: 70, arm: [60, 80], leg: [70, -90],
  }), pose({
    hip: [66, 166], trunk: 100, arm: [96, 92], leg: [74, -90],
  })], { props: [mat] }),
  'band-pull-apart': front([standing(100, 0, [92, 92]), standing(100, 0, [100, 115])]),
  'shoulder-dislocate': side([standing(100, 0, [100, 110]), standing(100, 0, [200, 220])]),
  'deep-squat-hold': side([standing(104, 30, [80, 90], [100, -40]), standing(104, 24, [90, 100], [104, -40])]),
} satisfies Record<string, Movement>;

export type MovementKey = keyof typeof movements;

export const movementKeys = Object.keys(movements) as MovementKey[];

export function isMovementKey(value: string): value is MovementKey {
  return Object.hasOwn(movements, value);
}

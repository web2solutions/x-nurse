import * as THREE from 'three';
import { spots, type SeaShape } from '../../../plate-layout';
import { part, solid } from './figures';
import {
  bump, grilled, matte, sculpt, seared, several, sweep, wet, whole, type Build, type Point,
} from './food-parts';

type Shell = {
  /** How far the edge is from the middle, at each angle. */
  edge: (angle: number) => number;
  /** How high the edge stands over the middle. */
  deep: number;
  /** The waves of the shell, at each angle and distance from the middle. */
  wave: (angle: number, out: number) => number;
  inside: THREE.Material;
  outside: THREE.Material;
};

/** One half of a shell, open to the top. */
function valve({
  edge, deep, wave, inside, outside,
}: Shell): THREE.Group {
  const layer = (grow: number, sink: number) => {
    const geometry = new THREE.RingGeometry(0.001, 1, 96, 18).rotateX(-Math.PI / 2);
    const place = geometry.getAttribute('position');
    Array.from({ length: place.count }, (_, index) => index).forEach((index) => {
      const [x, z] = [place.getX(index), place.getZ(index)];
      const [angle, out] = [Math.atan2(z, x), Math.hypot(x, z)];
      const reach = out * edge(angle) * grow;
      place.setXYZ(
        index,
        Math.cos(angle) * reach,
        sink + deep * out ** 2.4 + wave(angle, out),
        Math.sin(angle) * reach,
      );
    });
    geometry.computeVertexNormals();
    return geometry;
  };
  const group = new THREE.Group();
  Object.assign(outside, { side: THREE.DoubleSide });
  group.add(part(layer(0.97, 0.03), inside), part(layer(1.03, 0.008), outside));
  return group;
}

const pearl = (color: string) => solid(color, {
  roughness: 0.2, metalness: 0, clearcoat: 0.9, iridescence: 0.7, iridescenceIOR: 1.6,
});

/** Oysters on the half shell: a rough gray shell, pearl inside, and the soft body with its dark frill. */
const oyster: Build = (size) => {
  const count = Math.max(1, Math.min(5, Math.round(3 * size * size)));
  const grow = count === 1 ? 1.5 : 1.22;
  return Array.from({ length: count }, (_, index) => {
    const own = index * 1.7;
    const edge = (angle: number) => (
      0.36 + 0.1 * Math.cos(angle) + 0.05 * Math.cos(angle * 2)
      + 0.012 * Math.sin(angle * 5 + own) + 0.006 * Math.sin(angle * 11 + own * 2)
    );
    const body = whole(
      grow,
      -0.4 + index * 0.35,
      valve({
        edge,
        deep: 0.1,
        wave: (angle, out) => out ** 3 * (0.014 * Math.sin(angle * 6 + own) + 0.007 * Math.sin(angle * 13)),
        inside: pearl('#ece8df'),
        outside: matte('#7d7566', { roughness: 0.95 }, { rough: 0.06, grain: 20 }),
      }),
      // The dark frill around the body.
      part(sculpt((x, y, z) => {
        const angle = Math.atan2(z, x);
        const out = Math.hypot(x, z);
        const reach = out * edge(angle) * 0.82;
        return [
          Math.cos(angle) * reach + 0.01,
          0.075 + y * 0.02 + out ** 3 * (0.035 + 0.016 * Math.sin(angle * 19 + own)),
          Math.sin(angle) * reach,
        ];
      }, 110), wet('#5b5348', { rough: 0.012, grain: 16 })),
      part(sculpt((x, y, z) => {
        const wobble = 1 + 0.07 * Math.sin(x * 6 + own) + 0.06 * Math.sin(z * 8 + own);
        return [0.03 + x * 0.29 * wobble, 0.1 + y * 0.095 * wobble, z * 0.19 * wobble * (1 + 0.25 * x)];
      }, 72), solid('#bfae8c', { roughness: 0.2, metalness: 0, clearcoat: 1 })),
      // The muscle that held the shell.
      part(sculpt((x, y, z) => [-0.12 + x * 0.075, 0.165 + y * 0.035, 0.02 + z * 0.065], 24), wet('#efe6d2')),
    );
    if (count > 1) {
      const angle = (index / count) * Math.PI * 2 + 0.5;
      body.position.set(Math.cos(angle) * 0.56, 0, Math.sin(angle) * 0.5);
    }
    return body;
  });
};

/** A cooked shell, open: the lower half with the meat in it, and the upper half standing behind. */
const opened = (shell: () => Shell, hinge: number, lean: number, ...meat: THREE.Object3D[]) => {
  const lid = valve(shell());
  const upper = new THREE.Group();
  upper.position.set(0, 0.07, -hinge);
  upper.rotation.x = lean;
  lid.position.z = hinge;
  upper.add(lid);
  const group = new THREE.Group();
  group.add(valve(shell()), upper, ...meat);
  return group;
};

const mussel = several(6, 0.66, () => opened(
  () => ({
    // Narrow at the hinge, wide and round at the other end.
    edge: (angle) => 0.2 + 0.075 * Math.cos(angle * 2 - Math.PI) * -1 + 0.05 * Math.sin(angle),
    deep: 0.1,
    wave: (_angle, out) => 0.003 * Math.sin(out * 40),
    inside: pearl('#c9cdd8'),
    outside: solid('#1b2233', { roughness: 0.3, clearcoat: 0.9 }),
  }),
  0.14,
  -1.15,
  part(sculpt((x, y, z) => [
    x * 0.17 * (1 + 0.15 * Math.sin(z * 5)), 0.09 + y * 0.055, 0.02 + z * 0.1,
  ], 48), wet('#e08a3a', { rough: 0.02 })),
  part(sculpt((x, y, z) => [x * 0.19, 0.075 + y * 0.018 + 0.008 * Math.sin(x * 22), 0.03 + z * 0.12], 48), wet('#8c4f1f')),
));

const clam = several(6, 0.66, () => opened(
  () => ({
    edge: (angle) => 0.23 + 0.025 * Math.cos(angle * 2) + 0.012 * Math.sin(angle),
    deep: 0.11,
    wave: (_angle, out) => 0.006 * Math.sin(out * 46),
    inside: pearl('#f3ece0'),
    outside: matte('#c2a57e', { roughness: 0.7 }, { rough: 0.03, grain: 16 }),
  }),
  0.2,
  -1.2,
  part(sculpt((x, y, z) => [x * 0.13, 0.085 + y * 0.05, 0.02 + z * 0.1], 40), wet('#e6c79a', { rough: 0.02 })),
  part(sculpt((x, y, z) => [x * 0.09, 0.115 + y * 0.03, 0.05 + z * 0.045], 32), wet('#d9924f')),
));

/** The white muscle, brown from the pan on its flat side. */
const scallop = several(5, 0.56, () => {
  const group = new THREE.Group();
  const drum = (wide: number, low: number, high: number) => sculpt((x, y, z) => {
    const out = Math.hypot(x, z) || 1;
    const round = Math.min(1, out * 1.35) / out;
    const flat = Math.sign(y) * Math.min(1, Math.abs(y) * 1.5);
    return [x * round * wide, (low + high) / 2 + flat * ((high - low) / 2), z * round * wide];
  }, 56);
  group.add(
    part(drum(0.25, 0, 0.15), wet('#f0dfba', { rough: 0.01, grain: 5 })),
    part(drum(0.225, 0.12, 0.168), seared('#c07f3c', 0.95)),
  );
  return group;
});

/** The wide foot in its shell, pearl inside, with the row of holes along one side. */
const abalone: Build = (size) => {
  const edge = (angle: number) => 0.62 + 0.12 * Math.cos(angle * 2) + 0.03 * Math.cos(angle);
  const holes = Array.from({ length: 6 }, (_, index) => {
    const angle = 0.55 + index * 0.27;
    const reach = edge(angle) * 0.86;
    return part(
      new THREE.TorusGeometry(0.028, 0.012, 8, 18).rotateX(Math.PI / 2),
      matte('#4a3f38'),
      { at: [Math.cos(angle) * reach, 0.2, Math.sin(angle) * reach] },
    );
  });
  return [whole(
    size * 1.1,
    0.3,
    valve({
      edge,
      deep: 0.22,
      wave: (angle, out) => 0.008 * Math.sin(angle * 24) * out,
      inside: solid('#a9d3cf', {
        roughness: 0.18, metalness: 0.15, clearcoat: 1, iridescence: 1, iridescenceIOR: 2,
      }),
      outside: matte('#8b5a48', { roughness: 0.9 }, { rough: 0.05, grain: 18 }),
    }),
    ...holes,
    part(sculpt((x, y, z) => {
      const frill = 1 + 0.03 * Math.sin(Math.atan2(z, x) * 26);
      return [x * 0.52 * frill, 0.16 + y * 0.09, -0.05 + z * 0.33 * frill];
    }, 110), wet('#6d5a44', { rough: 0.02 })),
    part(sculpt((x, y, z) => [x * 0.45, 0.22 + y * 0.09, -0.05 + z * 0.27], 72), seared('#dcbd88', 0.45)),
  )];
};

/** A shell wound up to its point, lying on its side, with the meat at its mouth. */
const whelk = several(3, 0.56, () => {
  const turns = 5;
  // The first turn is the wide mouth, and each one above it is smaller.
  const narrow = (along: number) => 0.76 ** (along * turns);
  const path = (along: number): Point => {
    const angle = along * turns * Math.PI * 2;
    const reach = 0.16 * narrow(along);
    return [Math.cos(angle) * reach, 0.62 * (1 - narrow(along)), Math.sin(angle) * reach];
  };
  const shell = new THREE.Group();
  shell.add(
    part(
      sweep(path, (along) => 0.135 * narrow(along), [260, 20]),
      matte('#c79a63', { side: THREE.DoubleSide }, { rough: 0.02, grain: 12, sear: 0.35 }),
    ),
    // The dark line where two turns meet.
    part(sweep((along) => {
      const [x, y, z] = path(along * 0.9);
      return [x * 1.55, y + 0.1 * narrow(along * 0.9), z * 1.55];
    }, (along) => 0.014 * narrow(along), [260, 8]), matte('#7a5230')),
    part(sculpt((x, y, z) => [0.16 + x * 0.1, y * 0.13 - 0.02, z * 0.1 - 0.04], 32), wet('#e3b98a', { rough: 0.02 })),
  );
  shell.rotation.z = -1.25;
  shell.position.set(-0.28, 0.24, 0);
  const group = new THREE.Group();
  group.add(shell);
  return group;
});

/** Cooked and peeled shrimp: a thick curved body with coral bands, thin at the fan of the tail. */
const oneShrimp = () => {
  const group = new THREE.Group();
  const path = (along: number): Point => {
    const angle = -0.2 + along * 3.5;
    const reach = 0.27 - along * 0.05;
    return [Math.cos(angle) * reach, 0.12 - along * 0.05, Math.sin(angle) * reach];
  };
  const joints = 6;
  // Each joint swells and then narrows into the next one.
  const thick = (along: number) => (
    (0.122 - 0.072 * along)
    * Math.min(1, Math.sqrt(along * 9 + 0.02))
    * (0.94 + 0.09 * Math.abs(Math.sin(along * Math.PI * joints)))
  );
  const [flesh, coral] = [wet('#f6c3a4', { rough: 0.008, grain: 7 }), wet('#e56f45', { rough: 0.008, grain: 7 })];
  group.add(
    part(sweep(path, thick, [96, 20]), flesh),
    ...Array.from({ length: joints }, (_, index) => {
      const from = (index + 0.3) / joints;
      const at = (along: number) => from + along * (0.36 / joints);
      return part(sweep(
        (along) => path(at(along)),
        (along) => thick(at(along)) + 0.005 * Math.sin(along * Math.PI) - 0.001,
        [8, 20],
      ), coral);
    }),
  );
  const [x, y, z] = path(1);
  const [a, , c] = path(0.96);
  const away = Math.atan2(z - c, x - a);
  [-0.5, 0, 0.5].forEach((turn) => group.add(part(
    sculpt((u, v, w) => [0.1 + u * 0.12, v * 0.014, w * (0.03 + 0.022 * u)], 24),
    wet('#cf4526'),
    { at: [x, y, z], turn: [0, -(away + turn), 0] },
  )));
  return group;
};

/** The shrimp lie in a ring, side by side, so each one shows its whole curve. */
const shrimp: Build = (size) => {
  const count = Math.max(1, Math.min(6, Math.round(4 * size * size)));
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + 0.7;
    const one = whole(Math.min(1.1, Math.max(0.8, size)), 0.6 - angle, oneShrimp());
    const reach = count === 1 ? 0 : 0.5 * Math.max(1, count / 4) * Math.min(1.1, size);
    one.position.set(Math.cos(angle) * reach * 1.1, 0, Math.sin(angle) * reach);
    return one;
  });
};

const boiled = () => wet('#c9432a', { rough: 0.025, grain: 13 });

/** A pincer: a thick hand with two curved fingers, open. */
const pincer = (grow: number) => {
  const hand = new THREE.Group();
  hand.add(
    part(sculpt((x, y, z) => [x * 0.17, y * 0.085, z * 0.11], 36), boiled()),
    part(sweep((t) => [0.1 + t * 0.26, 0, -0.055 - 0.05 * Math.sin(t * Math.PI)], (t) => 0.055 * (1 - t * 0.85), [24, 12]), boiled()),
    part(sweep((t) => [0.1 + t * 0.24, 0, 0.055 + 0.05 * Math.sin(t * Math.PI)], (t) => 0.045 * (1 - t * 0.85), [24, 12]), boiled()),
  );
  hand.scale.setScalar(grow);
  return hand;
};

const eyes = (x: number, y: number, apart: number) => [-1, 1].map((side) => part(
  new THREE.SphereGeometry(0.03, 14, 10),
  solid('#17100d'),
  { at: [x, y, side * apart] },
));

/** A whole boiled crab: a wide shell, four legs on each side, and the claws in front. */
const crab: Build = (size) => {
  const body = new THREE.Group();
  const skin = boiled();
  body.add(
    part(sculpt((x, y, z) => {
      const spines = 1 + 0.025 * Math.sin(Math.atan2(z, x) * 22);
      return [x * 0.33 * spines + 0.06 * z * z * -1, 0.24 + y * (y > 0 ? 0.13 : 0.1), z * 0.5 * spines];
    }, 96), skin),
    ...eyes(0.31, 0.29, 0.09),
  );
  [-1, 1].forEach((side) => {
    [0, 1, 2, 3].forEach((leg) => {
      const back = 0.12 - leg * 0.13;
      const reach = 0.92 - Math.abs(leg - 1.2) * 0.06;
      body.add(part(sweep((t) => [
        back - t * (leg - 0.8) * 0.17,
        0.2 + 0.2 * Math.sin(t * Math.PI * 0.8) - 0.18 * t,
        side * (0.38 + t * (reach - 0.38)),
      ], (t) => (0.05 - 0.038 * t) * (1 - 0.25 * bump(t - 0.45, 0.06)), [36, 10]), skin));
    });
    const claw = pincer(1.15);
    claw.position.set(0.56, 0.2, side * 0.3);
    claw.rotation.y = side * 0.45;
    body.add(
      part(sweep((t) => [0.18 + t * 0.26, 0.22, side * (0.4 + 0.1 * Math.sin(t * Math.PI) - t * 0.04)], () => 0.06, [24, 10]), skin),
      claw,
    );
  });
  return [whole(size, -Math.PI / 2 + 0.2, body)];
};

/** A whole boiled lobster. The spiny one has no claws, and thick long feelers. */
const lobsterOf = (claws: boolean): Build => (size) => {
  const body = new THREE.Group();
  const skin = boiled();
  body.add(
    part(sculpt((x, y, z) => [
      0.28 + x * 0.36, 0.2 + y * 0.16, z * (0.17 - 0.04 * x),
    ], 64), skin),
    // The rings of the tail, each one over the next.
    ...Array.from({ length: 6 }, (_, index) => part(sculpt((x, y, z) => [
      -0.12 - index * 0.115 + x * 0.09, 0.17 - index * 0.008 + y * (0.14 - index * 0.012), z * (0.17 - index * 0.012),
    ], 32), skin)),
    ...[-0.7, -0.35, 0, 0.35, 0.7].map((turn) => part(
      sculpt((x, y, z) => [-0.12 + x * 0.13, y * 0.02, z * 0.06], 24),
      skin,
      { at: [-0.76, 0.09, 0], turn: [0, turn, 0] },
    )),
    ...eyes(0.6, 0.26, 0.07),
  );
  [-1, 1].forEach((side) => {
    body.add(part(sweep((t) => [
      0.6 + 0.25 * Math.sin(t * 2.2), 0.2 + 0.12 * Math.sin(t * Math.PI), side * (0.05 + t * (claws ? 0.45 : 0.6)),
    ], (t) => (claws ? 0.012 : 0.03) * (1 - 0.75 * t), [30, 8]), skin));
    [0, 1, 2, 3].forEach((leg) => body.add(part(sweep((t) => [
      0.4 - leg * 0.12 - t * 0.06, 0.14 + 0.1 * Math.sin(t * Math.PI) - 0.08 * t, side * (0.12 + t * 0.27),
    ], (t) => 0.024 - 0.015 * t, [18, 8]), skin)));
    if (!claws) return;
    const claw = pincer(1.2);
    claw.position.set(0.84, 0.15, side * 0.3);
    claw.rotation.y = side * 0.2;
    body.add(claw, part(sweep((t) => [
      0.5 + t * 0.2, 0.16, side * (0.12 + 0.18 * t),
    ], () => 0.042, [18, 8]), skin));
  });
  body.position.x = claws ? -0.12 : 0;
  return [whole(size, 0.3, body)];
};

const arms = (count: number, long: number, thick: number, skin: THREE.Material) => (
  Array.from({ length: count }, (_, index) => {
    const spread = (index - (count - 1) / 2) * (1.5 / count);
    return part(sweep((t) => [
      t * long, thick + 0.03 * Math.sin(t * 6 + index), Math.sin(spread) * t * long + 0.05 * Math.sin(t * 5 + index * 2),
    ], (t) => thick * (1 - 0.8 * t), [30, 10]), skin);
  })
);

/** Fried squid: rings of the body, and the bunch of its arms. */
const squid: Build = (size) => {
  const gold = seared('#dba95c', 0.7);
  const rings = spots(8 * size * size, 0.62 * size).map(({
    x, z, turn, tone,
  }, index) => {
    const ring = part(
      new THREE.TorusGeometry(0.16 + tone * 0.008, 0.052, 14, 40).scale(1, 1, 1.5).rotateX(-Math.PI / 2),
      gold,
    );
    ring.position.set(x, 0.09 + (index % 3) * 0.05, z);
    ring.rotation.set(Math.sin(turn * 3) * 0.35, turn, Math.cos(turn * 5) * 0.35);
    return ring;
  });
  const bunch = whole(Math.min(1, size), 0.4, ...arms(7, 0.42, 0.04, seared('#c58a5c', 0.5)));
  bunch.position.set(0.32 * size, 0.12, 0.38 * size);
  return [...rings, bunch];
};

/** Grilled cuttlefish: the flat oval body with its fin, and short arms. */
const cuttlefish: Build = (size) => {
  const skin = grilled('#ecd9b8', '#7a4a22', 0.35);
  const bunch = whole(1, 0, ...arms(8, 0.4, 0.045, seared('#c9a27a', 0.5)));
  bunch.position.set(0.5, 0.06, 0);
  return [whole(
    size,
    0.3,
    part(sculpt((x, y, z) => {
      const angle = Math.atan2(z, x);
      return [
        -0.15 + x * 0.72, 0.06 + y * 0.02 + 0.02 * Math.sin(angle * 18) * Math.hypot(x, z) ** 4, z * 0.46,
      ];
    }, 110), wet('#d8bd94', { rough: 0.02, sear: 0.4 })),
    part(sculpt((x, y, z) => [-0.12 + x * 0.66, 0.12 + y * 0.12, z * 0.35], 72), skin),
    bunch,
  )];
};

/** Grilled octopus: thick arms that curl at the tip, with two rows of suckers. */
const octopus: Build = (size) => {
  const count = Math.max(1, Math.min(4, Math.round(3 * size)));
  return Array.from({ length: count }, (_, index) => {
    const path = (along: number): Point => {
      const angle = along ** 1.6 * 5.4;
      const reach = 0.78 * (1 - along) ** 0.9 + 0.05;
      return [0.32 - Math.cos(angle) * reach, 0.13 - 0.03 * along, Math.sin(angle) * reach * 0.62];
    };
    const thick = (along: number) => 0.13 * (1 - along) ** 0.75 * Math.min(1, along * 18 + 0.3) + 0.018;
    const cups = Array.from({ length: 2 * 22 }, (_unused, cup) => {
      const along = 0.05 + (Math.floor(cup / 2) / 22) * 0.82;
      const radius = thick(along);
      const [x, y, z] = path(along);
      const [a, , c] = path(along + 0.01);
      const away = Math.atan2(c - z, a - x) + Math.PI / 2;
      const tilt = cup % 2 ? 0.25 : 0.8;
      const sucker = part(
        new THREE.TorusGeometry(radius * 0.27, radius * 0.13, 8, 16),
        matte('#ecc9b0'),
        { at: [
          x + Math.cos(away) * Math.cos(tilt) * radius,
          y + Math.sin(tilt) * radius,
          z + Math.sin(away) * Math.cos(tilt) * radius,
        ] },
      );
      sucker.lookAt(
        x + Math.cos(away) * Math.cos(tilt) * 9,
        y + Math.sin(tilt) * 9,
        z + Math.sin(away) * Math.cos(tilt) * 9,
      );
      return sucker;
    });
    const arm = whole(Math.min(1.1, size), 0.25 - index * 0.12, part(sweep(path, thick, [110, 18]), seared('#8f4a42', 0.6)), ...cups);
    arm.position.z = (index - (count - 1) / 2) * 0.46 * size;
    arm.position.x = (index % 2 ? -0.14 : 0.08) * size;
    return arm;
  });
};

const seafood: Record<SeaShape, Build> = {
  oyster,
  mussel,
  clam,
  scallop,
  abalone,
  whelk,
  shrimp,
  crab,
  lobster: lobsterOf(true),
  spinyLobster: lobsterOf(false),
  squid,
  cuttlefish,
  octopus,
};

export default seafood;

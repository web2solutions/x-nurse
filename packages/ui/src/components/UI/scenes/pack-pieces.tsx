import * as THREE from 'three';
import { packCoil, type PackForm, type Prop } from '../../../scene-layout';
import {
  capsule, glass, lathe, metal, part, solid,
} from './figures';

type Pack = Extract<Prop, { kind: 'pack' }>;

const INK = '#0b1220';
const SHORT = 256;

/** The share of the width of a label that a visitor sees from the front. */
const rooms: Record<PackForm, number> = {
  vial: 0.32, liquid: 0.32, pen: 0.7, capsules: 0.42, cream: 0.5, spray: 0.4,
};

/** Cuts a name into two lines at a space, so a long one stays large enough to read. */
export function labelLines(name: string): string[] {
  if (name.length <= 12) return [name];
  const words = name.split(' ');
  if (words.length === 1) return [name];
  const lengths = words.map((_, at) => Math.max(
    words.slice(0, at + 1).join(' ').length,
    words.slice(at + 1).join(' ').length,
  )).slice(0, -1);
  const cut = lengths.indexOf(Math.min(...lengths)) + 1;
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
}

/** The silver film of a label, with the colors it throws back. */
const film: readonly [number, string][] = [
  [0, '#b9a7ff'], [0.1, '#8fe3ff'], [0.2, '#d9ffe9'], [0.3, '#f4f7ff'], [0.7, '#f4f7ff'],
  [0.8, '#ffe3f4'], [0.9, '#a5d8ff'], [1, '#c4b5fd'],
];

/** The paper of a label: the purpose in its color, the name in large, and the amount. */
function paper({ label: [name, amount, note], color, form }: Pack, wide: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SHORT * wide * 2);
  canvas.height = SHORT * 2;
  const brush = canvas.getContext('2d');
  if (brush) {
    const { width, height } = canvas;
    const shine = brush.createLinearGradient(0, height * 0.2, width, height * 0.8);
    film.forEach(([at, tone]) => shine.addColorStop(at, tone));
    brush.fillStyle = shine;
    brush.fillRect(0, 0, width, height);
    brush.fillStyle = color;
    brush.fillRect(0, 0, width, height * 0.21);
    brush.fillRect(0, height * 0.965, width, height * 0.035);
    brush.textAlign = 'center';
    brush.textBaseline = 'middle';
    // A round label turns away at its sides, so the text keeps to the part that faces the visitor.
    const room = width * rooms[form];
    const write = (text: string, weight: number, size: number, tone: string, at: number) => {
      brush.fillStyle = tone;
      brush.font = `${weight} ${height * size}px Inter, system-ui, sans-serif`;
      brush.fillText(text, width / 2, height * at, room);
    };
    write(note, 700, 0.105, INK, 0.11);
    const lines = labelLines(name);
    const pair = lines.length > 1;
    lines.forEach((line, index) => {
      write(line, 900, pair ? 0.2 : 0.29, INK, pair ? 0.36 + index * 0.21 : 0.47);
    });
    write(amount, 800, 0.17, '#b91c1c', 0.81);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const plastic = (color: string) => solid(color, { roughness: 0.45, clearcoat: 0.3 });

/** What the label goes around: its radius, its height, its middle, and how much of the turn. */
type Wrap = { radius: number; tall: number; at: number; turn: number };

const wraps: Record<PackForm, Wrap> = {
  vial: {
    radius: 0.426, tall: 1.08, at: -0.2, turn: 3.3,
  },
  liquid: {
    radius: 0.426, tall: 1.08, at: -0.2, turn: 3.3,
  },
  pen: {
    radius: 0.232, tall: 1.12, at: 0.18, turn: 2.7,
  },
  capsules: {
    radius: 0.655, tall: 0.72, at: -0.3, turn: 2.4,
  },
  cream: {
    radius: 0.835, tall: 0.5, at: -0.58, turn: 1.9,
  },
  spray: {
    radius: 0.425, tall: 0.8, at: -0.4, turn: 2.8,
  },
};

/** Light on glass. It adds to what is behind it, so clear glass shines and hides nothing. */
const shine = () => solid('#000000', {
  roughness: 0.04,
  metalness: 0,
  clearcoat: 1,
  clearcoatRoughness: 0.02,
  envMapIntensity: 2.4,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

/** The outside of a vial: tall glass, a shoulder, and a narrow neck under the seal. */
const vialWall: [number, number][] = [
  [0, -0.96], [0.36, -0.96], [0.4, -0.93], [0.42, -0.86], [0.42, 0.4], [0.4, 0.5],
  [0.34, 0.58], [0.26, 0.64], [0.24, 0.7], [0.24, 0.76],
];

const bottle = () => [
  part(lathe(vialWall, 72), solid('#eaf4ff', {
    transparent: true, opacity: 0.16, roughness: 0.04, side: THREE.DoubleSide, depthWrite: false,
  })),
  part(lathe(vialWall, 72), shine()),
  // The floor of the glass is thick and catches the light.
  part(lathe([[0, -0.95], [0.37, -0.95], [0.41, -0.9], [0.38, -0.86], [0, -0.87]], 64), solid('#cfe6ff', {
    transparent: true, opacity: 0.5, roughness: 0.08,
  })),
];

/** The crimped cap of a vial: the aluminium seal, and the glossy lid that flips off. */
const crimp = (color: string) => [
  part(lathe([[0.25, 0.7], [0.3, 0.69], [0.318, 0.72], [0.31, 0.76], [0.31, 0.94], [0.29, 0.97], [0, 0.97]], 72), solid('#eef1f6', { metalness: 0.6, roughness: 0.3, clearcoat: 0, envMapIntensity: 1.6 })),
  part(lathe([[0, 0.975], [0.31, 0.975], [0.338, 1], [0.338, 1.1], [0.31, 1.14], [0.24, 1.15], [0.22, 1.132], [0, 1.132]], 72), solid(color, {
    roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3,
  })),
];

/** The dried cake a vial arrives with: white, dull, and a little uneven on top. */
function cake(): THREE.Object3D {
  const shape = lathe([[0, -0.9], [0.34, -0.9], [0.37, -0.86], [0.37, -0.68], [0.32, -0.65], [0.18, -0.67], [0, -0.66]], 56);
  const at = shape.getAttribute('position');
  for (let index = 0; index < at.count; index += 1) {
    const [x, y, z] = [at.getX(index), at.getY(index), at.getZ(index)];
    if (y > -0.7) at.setY(index, y + Math.sin(x * 13 + z * 5) * 0.014 + Math.cos(z * 17) * 0.011);
  }
  shape.computeVertexNormals();
  return part(shape, solid('#ffffff', { roughness: 1, clearcoat: 0 }));
}

const pieces: Record<PackForm, (color: string) => THREE.Object3D[]> = {
  vial: (color) => [cake(), ...bottle(), ...crimp(color)],
  liquid: (color) => [
    part(new THREE.CylinderGeometry(0.37, 0.37, 1.2, 56), solid('#bfe3ff', { transparent: true, opacity: 0.5, depthWrite: false }), { at: [0, -0.28, 0] }),
    ...bottle(),
    ...crimp(color),
  ],
  pen: (color) => [
    part(new THREE.CylinderGeometry(0.225, 0.225, 1.2, 40), plastic('#f1f5f9'), { at: [0, 0.18, 0] }),
    part(new THREE.CylinderGeometry(0.21, 0.19, 0.62, 40), solid('#dbeafe', { transparent: true, opacity: 0.45 }), { at: [0, -0.62, 0] }),
    part(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 28), solid('#bfe3ff', { transparent: true, opacity: 0.8 }), { at: [0, -0.58, 0] }),
    part(new THREE.CylinderGeometry(0.23, 0.23, 0.06, 40), metal(), { at: [0, -0.33, 0] }),
    part(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 40), plastic(color), { at: [0, 0.86, 0] }),
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 40), plastic('#e2e8f0'), { at: [0, 1.02, 0] }),
  ],
  capsules: (color) => [
    part(lathe([[0, -0.94], [0.58, -0.94], [0.64, -0.88], [0.64, 0.32], [0.5, 0.48], [0.5, 0.58]], 56), glass()),
    part(new THREE.CylinderGeometry(0.56, 0.56, 0.28, 48), plastic(color), { at: [0, 0.72, 0] }),
    ...Array.from({ length: 16 }, (_, index) => {
      const angle = index * 2.39996;
      const reach = index % 5 === 0 ? 0 : 0.36;
      return capsule(color, {
        at: [Math.cos(angle) * reach, -0.77 + Math.floor(index / 5) * 0.27, Math.sin(angle) * reach],
        turn: [Math.PI / 2 + Math.sin(index) * 0.35, 0, angle],
      });
    }),
  ],
  cream: (color) => [
    part(lathe([[0, -0.94], [0.74, -0.94], [0.82, -0.88], [0.82, -0.26], [0.76, -0.22]], 64), plastic('#f8fafc')),
    part(lathe([[0, -0.2], [0.8, -0.2], [0.85, -0.16], [0.85, 0.1], [0.8, 0.15], [0, 0.15]], 64), plastic(color)),
    part(new THREE.TorusGeometry(0.83, 0.02, 10, 80), metal(), { at: [0, -0.2, 0], turn: [Math.PI / 2, 0, 0] }),
  ],
  spray: (color) => [
    part(lathe([[0, -0.94], [0.36, -0.94], [0.415, -0.88], [0.415, 0.08], [0.34, 0.22], [0.2, 0.3], [0.2, 0.4]], 56), solid('#e0f2fe', { transparent: true, opacity: 0.75 })),
    part(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 40), plastic(color), { at: [0, 0.42, 0] }),
    part(new THREE.CylinderGeometry(0.4, 0.36, 0.07, 48), plastic('#f8fafc'), { at: [0, 0.54, 0] }),
    part(new THREE.CylinderGeometry(0.06, 0.13, 0.52, 32), plastic('#f8fafc'), { at: [0, 0.83, 0] }),
  ],
};

/**
 * One item in the form it is published in, with its name and amount on the label. The chain of a
 * peptide stands beside it, one bead for each amino acid, so nothing covers the label.
 */
export default class PackPiece {
  readonly object = new THREE.Group();

  readonly #coil = new THREE.Group();

  readonly #paper: THREE.CanvasTexture;

  constructor(prop: Pack) {
    const { form, color, beads } = prop;
    const wrap = wraps[form];
    // The text of a pen goes along its barrel.
    const across = form === 'pen' ? wrap.tall : wrap.radius * wrap.turn;
    const down = form === 'pen' ? wrap.radius * wrap.turn : wrap.tall;
    this.#paper = paper(prop, across / down);
    if (form === 'pen') {
      this.#paper.center.set(0.5, 0.5);
      this.#paper.rotation = -Math.PI / 2;
    }
    const pack = new THREE.Group();
    pack.add(...pieces[form](color), part(
      new THREE.CylinderGeometry(
        wrap.radius,
        wrap.radius,
        wrap.tall,
        48,
        1,
        true,
        -wrap.turn / 2,
        wrap.turn,
      ),
      solid('#ffffff', {
        map: this.#paper, roughness: 0.32, clearcoat: 0.6, iridescence: 0.5, iridescenceIOR: 1.6,
      }),
      { at: [0, wrap.at, 0] },
    ));
    if (form === 'pen') {
      pack.rotation.z = -0.5;
      pack.scale.setScalar(1.05);
    }
    this.object.add(pack);
    if (beads.length === 0) return;
    pack.position.x = -0.62;
    this.#string(beads);
    this.#coil.position.x = 0.84;
    this.object.add(this.#coil);
  }

  #string(beads: readonly string[]): void {
    const { places, size } = packCoil(beads.length);
    const points = places.map((place) => new THREE.Vector3(...place));
    const spheres = new THREE.InstancedMesh(
      new THREE.SphereGeometry(size, beads.length > 80 ? 16 : 28, beads.length > 80 ? 10 : 20),
      solid('#ffffff'),
      beads.length,
    );
    const at = new THREE.Matrix4();
    points.forEach((point, index) => {
      spheres.setMatrixAt(index, at.setPosition(point));
      spheres.setColorAt(index, new THREE.Color(beads[index]));
    });
    spheres.castShadow = true;
    this.#coil.add(spheres);
    if (points.length > 1) {
      this.#coil.add(part(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(points),
          Math.min(points.length * 6, 600),
          size * 0.34,
          8,
        ),
        metal(),
      ));
    }
  }

  /** The chain turns on itself; the label stays in front. */
  turn(seconds: number): void {
    this.#coil.rotation.y = seconds * 0.35;
  }

  dispose(): void {
    this.#paper.dispose();
  }
}

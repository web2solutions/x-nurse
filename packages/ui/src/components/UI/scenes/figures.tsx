import * as THREE from 'three';
import type { FigureKind } from '../../../scene-layout';

const steel = '#c8d3e6';
const shade = '#1b2a4a';

export const solid = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) => (
  new THREE.MeshPhysicalMaterial({
    color, roughness: 0.28, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.2, ...extra,
  })
);

export const metal = (color = steel) => solid(color, { metalness: 0.9, roughness: 0.25, clearcoat: 0 });

export const glass = () => solid('#dbeafe', {
  transparent: true, opacity: 0.2, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false,
});

type Place = { at?: [number, number, number]; turn?: [number, number, number] };

export const part = (geometry: THREE.BufferGeometry, material: THREE.Material, place: Place = {}) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...(place.at ?? [0, 0, 0]));
  mesh.rotation.set(...(place.turn ?? [0, 0, 0]));
  return mesh;
};

export const lathe = (profile: [number, number][], segments = 48) => new THREE.LatheGeometry(
  profile.map(([x, y]) => new THREE.Vector2(x, y)),
  segments,
);

export const capsule = (color: string, place: Place) => {
  const pill = new THREE.Group();
  const half = () => new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const tube = () => new THREE.CylinderGeometry(0.17, 0.17, 0.2, 20, 1, true);
  pill.add(
    part(tube(), solid(color), { at: [0, 0.1, 0] }),
    part(half(), solid(color), { at: [0, 0.2, 0] }),
    part(tube(), solid('#f8fafc'), { at: [0, -0.1, 0] }),
    part(half(), solid('#f8fafc'), { at: [0, -0.2, 0], turn: [Math.PI, 0, 0] }),
  );
  pill.position.set(...(place.at ?? [0, 0, 0]));
  pill.rotation.set(...(place.turn ?? [0, 0, 0]));
  return pill;
};

/** A two-color capsule as one piece, for a scene that shows many of them. */
export const pillGeometry = (color: string): THREE.BufferGeometry => {
  // Every face has its own corners, so the two colors meet on a clean line.
  const geometry = new THREE.CapsuleGeometry(0.2, 0.36, 8, 20, 2).toNonIndexed();
  const own = new THREE.Color(color);
  const white = new THREE.Color('#f8fafc');
  const places = geometry.getAttribute('position');
  const faceHeight = (index: number) => {
    const first = index - (index % 3);
    return places.getY(first) + places.getY(first + 1) + places.getY(first + 2);
  };
  const colors = Array.from({ length: places.count }, (_, index) => (
    (faceHeight(index) > 0 ? own : white).toArray()
  ));
  return geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors.flat(), 3));
};

const builders: Record<FigureKind, (color: string) => THREE.Object3D[]> = {
  peptide: (color) => {
    const tones = [color, '#34d399', '#818cf8', '#f59e0b', color, '#f87171', '#34d399', color, '#818cf8'];
    const places = tones.map((_, index) => new THREE.Vector3(
      (index - 4) * 0.3,
      Math.cos(index * 1.75) * 0.48,
      Math.sin(index * 1.75) * 0.48,
    ));
    const links = places.slice(1).map((to, index) => {
      const way = to.clone().sub(places[index]!);
      const link = part(new THREE.CylinderGeometry(0.05, 0.05, way.length(), 10), metal());
      link.position.copy(to).addScaledVector(way, -0.5);
      link.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
      return link;
    });
    const beads = tones.map((tone, index) => part(
      new THREE.SphereGeometry(0.2, 28, 20),
      solid(tone),
      { at: places[index]!.toArray() },
    ));
    return [...links, ...beads];
  },
  steroid: (color) => [
    part(lathe([[0, -1], [0.42, -1], [0.52, -0.97], [0.55, -0.88], [0.55, 0.34], [0.53, 0.44], [0.45, 0.54], [0.32, 0.61], [0.22, 0.68], [0.2, 0.76]], 64), glass()),
    part(new THREE.CylinderGeometry(0.49, 0.49, 0.95, 40), solid(color, { transparent: true, opacity: 0.9 }), { at: [0, -0.46, 0] }),
    part(new THREE.CylinderGeometry(0.27, 0.27, 0.24, 48), metal(), { at: [0, 0.88, 0] }),
    part(new THREE.CylinderGeometry(0.24, 0.25, 0.1, 48), solid(color), { at: [0, 1.05, 0] }),
  ],
  SARM: (color) => [
    part(new THREE.TorusGeometry(0.95, 0.1, 18, 72), solid(color)),
    ...Array.from({ length: 12 }, (_, hour) => {
      const angle = (hour / 12) * Math.PI * 2;
      return part(new THREE.BoxGeometry(0.05, hour % 3 ? 0.1 : 0.2, 0.05), metal(), {
        at: [Math.sin(angle) * 0.74, Math.cos(angle) * 0.74, 0], turn: [0, 0, -angle],
      });
    }),
    capsule(color, { at: [0.15, 0.15, 0], turn: [0, 0, -Math.PI / 4] }),
  ],
  supplement: (color) => [
    part(lathe([[0, -0.95], [0.68, -0.95], [0.74, -0.85], [0.74, 0.5], [0.58, 0.7], [0.58, 0.82]]), glass()),
    part(new THREE.CylinderGeometry(0.64, 0.64, 0.28, 40), solid(color), { at: [0, 0.95, 0] }),
    ...([[-0.3, -0.7, 0.2, 1.4], [0.28, -0.7, 0.15, 0.5], [0, -0.68, -0.3, 2.1], [-0.2, -0.35, -0.1, 0.8],
      [0.25, -0.3, 0.1, 2.4], [0.02, 0, 0.12, 1.2]] as const)
      .map(([x, y, z, turn]) => capsule(color, { at: [x, y, z], turn: [0.4, 0, turn] })),
  ],
  supply: (color) => [
    part(new THREE.BoxGeometry(1.5, 1.9, 0.9), solid(shade)),
    ...[0, 1, 2].flatMap((row) => [0, 1].flatMap((column) => {
      const open = row === 1 && column === 1 ? 0.42 : 0;
      const x = column ? 0.36 : -0.36;
      const y = 0.6 - row * 0.6;
      return [
        part(new THREE.BoxGeometry(0.64, 0.5, 0.2), solid(open ? color : '#2b406d'), { at: [x, y, 0.42 + open] }),
        part(new THREE.SphereGeometry(0.06, 14, 10), metal(), { at: [x, y, 0.56 + open] }),
        ...(open ? [
          part(new THREE.BoxGeometry(0.56, 0.36, 0.5), solid(color), { at: [x, y - 0.05, 0.5] }),
          capsule(color, { at: [x, y + 0.2, 0.62], turn: [0, 0, 1.2] }),
        ] : []),
      ];
    })),
  ],
  stack: (color) => ([[1.5, color], [1.15, '#38bdf8'], [1.35, '#34d399'], [0.85, '#f59e0b'], [0.55, '#f472b6']] as const)
    .map(([width, tone], index) => part(new THREE.BoxGeometry(width, 0.34, 0.75), solid(tone), {
      at: [(width - 1.5) / 2 + index * 0.12, index * 0.4 - 0.8, 0],
    })),
  food: (color) => [
    part(lathe([[0, -0.1], [0.65, -0.1], [1.05, 0.08], [1.1, 0.12], [1.02, 0.1], [0.62, -0.03], [0, -0.03]], 64), solid('#f1f5f9')),
    part(new THREE.SphereGeometry(0.3, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2), solid('#f87171'), { at: [-0.4, 0, 0.15] }),
    part(new THREE.SphereGeometry(0.4, 28, 20), solid('#fff7ed'), { at: [0.35, 0.02, 0.28] }).translateY(-0.02),
    part(new THREE.SphereGeometry(0.17, 24, 16), solid('#fbbf24'), { at: [0.35, 0.35, 0.28] }),
    ...[0, 1, 2, 3].map((leaf) => part(new THREE.SphereGeometry(0.24, 18, 12), solid(color), {
      at: [-0.15 + leaf * 0.17, 0.12 + (leaf % 2) * 0.1, -0.42],
    })),
  ],
  exercise: (color) => {
    const skin = () => solid('#334b7d');
    const limb = (radius: number, length: number, place: Place, tone = skin()) => part(
      new THREE.CapsuleGeometry(radius, length, 8, 20),
      tone,
      place,
    );
    return [
      part(new THREE.SphereGeometry(0.22, 28, 20), skin(), { at: [0, 1.05, 0] }),
      limb(0.27, 0.5, { at: [0, 0.15, 0] }),
      limb(0.15, 0.16, { at: [-0.15, 0.5, 0.2], turn: [0, 0, Math.PI / 2] }, solid(color)),
      limb(0.15, 0.16, { at: [0.15, 0.5, 0.2], turn: [0, 0, Math.PI / 2] }, solid(color)),
      ...[-1, 1].flatMap((side) => [
        limb(0.12, 0.4, { at: [side * 0.48, 0.4, 0], turn: [0, 0, side * 0.35] }, solid(color)),
        limb(0.09, 0.42, { at: [side * 0.66, -0.1, 0.08], turn: [-0.2, 0, side * 0.2] }),
        limb(0.16, 0.45, { at: [side * 0.18, -0.55, 0], turn: [0, 0, side * 0.08] }),
        limb(0.11, 0.45, { at: [side * 0.22, -1.15, 0] }),
      ]),
    ];
  },
  program: (color) => [
    part(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 20), metal(), { turn: [0, 0, Math.PI / 2] }),
    ...[-1, 1].flatMap((side) => ([[0.72, 0.16, color], [0.6, 0.14, '#334b7d'], [0.42, 0.12, color]] as const)
      .map(([radius, width, tone], index) => part(new THREE.CylinderGeometry(radius, radius, width, 48), solid(tone), {
        at: [side * (0.72 + index * 0.17), 0, 0], turn: [0, 0, Math.PI / 2],
      }))),
  ],
};

/** The figure of one domain, about two units tall, built in code (decision 0026). */
export default function domainFigure(kind: FigureKind, color: string): THREE.Group {
  const group = new THREE.Group();
  group.add(...builders[kind](color));
  if (kind === 'food') group.rotation.x = 0.55;
  if (kind === 'program') group.rotation.y = 0.5;
  return group;
}

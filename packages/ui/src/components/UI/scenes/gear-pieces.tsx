import * as THREE from 'three';
import { lathe, metal, part, solid } from './figures';

const across: [number, number, number] = [0, 0, Math.PI / 2];

/** One plate of a bar, with its rim and its steel middle. */
export function disc(radius: number, width: number, color: string): THREE.Group {
  const half = width / 2;
  const profile: [number, number][] = [
    [0.1, -half], [radius * 0.55, -half], [radius * 0.6, -width * 0.3],
    [radius * 0.84, -width * 0.3], [radius * 0.88, -half], [radius, -width * 0.4],
  ];
  const mirrored = [...profile].reverse().map(([x, y]): [number, number] => [x, -y]);
  return new THREE.Group().add(
    part(lathe([...profile, ...mirrored], 72), solid(color, {
      roughness: 0.5, clearcoat: 0.3, side: THREE.DoubleSide,
    }), { turn: across }),
    part(new THREE.CylinderGeometry(0.16, 0.16, width * 1.08, 32), metal(), { turn: across }),
  );
}

export const steelBar = (length: number): THREE.Group => new THREE.Group().add(
  part(new THREE.CylinderGeometry(0.055, 0.055, length, 24), metal(), { turn: across }),
);

export const dumbbell = (color: string): THREE.Group => new THREE.Group().add(
  part(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 20), metal(), { turn: across }),
  ...[-1, 1].map((side) => part(
    new THREE.CylinderGeometry(0.3, 0.3, 0.4, 6),
    solid(color, { roughness: 0.6 }),
    { at: [side * 0.5, 0, 0], turn: [Math.PI / 6, 0, Math.PI / 2] },
  )),
);

export const kettlebell = (color: string): THREE.Group => new THREE.Group().add(
  part(new THREE.SphereGeometry(0.46, 40, 28), solid(color, { roughness: 0.45 }), { at: [0, 0.42, 0] }),
  part(new THREE.TorusGeometry(0.27, 0.075, 18, 44, Math.PI * 1.25), metal('#8c9ab5'), {
    at: [0, 0.98, 0], turn: [0, 0, -Math.PI * 0.125],
  }),
);

export const blister = (color: string): THREE.Group => new THREE.Group().add(
  part(new THREE.BoxGeometry(1.15, 0.05, 0.78), metal('#cfd8e8')),
  ...[-0.36, 0, 0.36].flatMap((x) => [-0.18, 0.18].map((z) => part(
    new THREE.SphereGeometry(0.13, 24, 14).scale(1, 0.62, 1),
    solid(color),
    { at: [x, 0.05, z] },
  ))),
);

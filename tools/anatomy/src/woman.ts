import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { womanly, type Body, type Sex } from './bodies.ts';
import type { Real } from './atlas-hra.ts';
import type { Mesh } from './mesh.ts';
import type { Box } from './person.ts';
import type { Place } from './systems.ts';

type Point = [number, number, number];

const boxOf = (meshes: readonly Mesh[]): Box => {
  const box: Box = { low: [9, 9, 9], high: [-9, -9, -9] };
  meshes.forEach(({ points }) => {
    for (let at = 0; at < points.length; at += 1) {
      box.low[at % 3] = Math.min(box.low[at % 3]!, points[at]!);
      box.high[at % 3] = Math.max(box.high[at % 3]!, points[at]!);
    }
  });
  return box;
};

const rules: readonly (readonly [RegExp, Place])[] = [
  [/^VH_F_(ilium|ischium|pubis)_compact/u, { system: 'skeletal', label: 'Bacia', tone: 'bone' }],
  [/^VH_F_(sacrum|coccyx)/u, { system: 'skeletal', label: 'Coluna', tone: 'bone' }],
  [/urinary_bladder|trigone/u, { system: 'urinary', label: 'Bexiga', tone: 'bladder' }],
  [/ovary/u, { system: 'reproductive', label: 'Ovários', tone: 'ovary' }],
  [/uterine_tube|fallopian/u, { system: 'reproductive', label: 'Tubas uterinas', tone: 'tube' }],
  [/cervi/u, { system: 'reproductive', label: 'Colo do útero', tone: 'cervix' }],
  [/uter|cornua/u, { system: 'reproductive', label: 'Útero', tone: 'uterus' }],
  // As in a plate of anatomy, one breast keeps its fat and the other one shows what is inside.
  [/fat_R/u, { system: 'reproductive', label: 'Gordura da mama', tone: 'fat' }],
  [/lobes/u, { system: 'reproductive', label: 'Lobos da mama', tone: 'lobe' }],
  [/ducts|sinuses/u, { system: 'reproductive', label: 'Ductos da mama', tone: 'milk' }],
  [/areola|nipple/u, { system: 'reproductive', label: 'Aréola e mamilo', tone: 'areola' }],
];
const pelvis = /^VH_F_(ilium|ischium|pubis)_compact/u;
const breast = /fat|lobes|ducts|sinuses|areola|nipple/u;

/** The parts of the man that a woman does not have, or has from the other atlas. */
export const ofMen = /testis|epididymis|deferent duct|seminal vesicle|^prostate|of penis|^glans penis|hip bone|sacrum|urinary bladder/iu;

/** The tip of the breast on the skin, on one side. */
const tipOf = ({ smooth, open }: Body, side: number): Point => {
  let [best, most] = [0, -Infinity];
  for (let at = 0; at < open.length; at += 3) {
    const [x, y] = [open[at]! * side, open[at + 1]!];
    if (x > 0.45 && x < 1.2 && y > 3.6 && y < 4.5 && smooth.points[at + 2]! > most) {
      [best, most] = [at, smooth.points[at + 2]!];
    }
  }
  return smooth.points.slice(best, best + 3) as Point;
};

/** The reach of the breast from its tip, and how far its border goes under the chest. */
const REACH = 0.135;
const SINK = 0.07;

/** Keeps the round part of the fat of the breast; its thin sheet up to the neck is left out. */
const mound = ({ points, faces }: Mesh, [x, y]: Point): Mesh => {
  const far = (at: number) => (
    Math.hypot(points[at * 3]! - x, points[at * 3 + 1]! - y - 0.02) / REACH);
  const kept: number[] = [];
  for (let at = 0; at < faces.length; at += 3) {
    const own = [faces[at]!, faces[at + 1]!, faces[at + 2]!];
    if (own.every((corner) => far(corner) < 1)) kept.push(...own);
  }
  return {
    points: points.map((value, at) => (
      at % 3 === 2 ? value - SINK * Math.min(1, far(Math.floor(at / 3))) ** 5 : value)),
    faces: Uint32Array.from(kept),
  };
};

export type Woman = {
  /** The organs of a woman, in the scene. */
  organs: { name: string; place: Place; mesh: Mesh }[];
  /** Moves a part of the man to the same place inside the woman. */
  shaped: (mesh: Mesh) => Mesh;
  /** Lays the muscles of the chest flat under the breasts; the ones of the man are fuller. */
  flat: (mesh: Mesh) => Mesh;
};

/**
 * The inside of the woman (decision 0051): the parts both sexes have follow the skin from the man
 * to the woman; the pelvis, the bladder, the womb, the ovaries, and the breasts are real ones of
 * the Human Reference Atlas, seated on that pelvis and under that skin.
 */
export function womanOf(
  bodies: Record<Sex, Body>,
  hips: readonly Mesh[],
  real: readonly Real[],
): Woman {
  const move = womanly(bodies);
  const shaped = ({ points, faces }: Mesh): Mesh => ({ points: move(points), faces });
  const [from, to] = [
    boxOf(real.filter(({ name }) => pelvis.test(name)).map(({ mesh }) => mesh)),
    boxOf(hips.map(shaped)),
  ];
  const size = [0, 1, 2]
    .map((axis) => (to.high[axis]! - to.low[axis]!) / (from.high[axis]! - from.low[axis]!));
  const organs = real.flatMap(({ name, mesh }) => {
    const place = rules.find(([shape]) => shape.test(name))?.[1];
    if (!place) return [];
    const side = name.endsWith('_R') ? -1 : 1;
    let seat = (value: number, axis: number) => (
      to.low[axis]! + (value - from.low[axis]!) * size[axis]!);
    if (breast.test(name)) {
      const nipple = boxOf(real.filter((own) => own.name === `VH_F_nipple_${side > 0 ? 'L' : 'R'}`)
        .map((own) => own.mesh));
      const tip = tipOf(bodies.women, side);
      const own = [(nipple.low[0] + nipple.high[0]) / 2, (nipple.low[1] + nipple.high[1]) / 2,
        nipple.high[2]];
      seat = (value, axis) => tip[axis]! + (value - own[axis]!) * size[1]!;
    }
    const whole = mesh.points.map((value, at) => seat(value, at % 3));
    const placed = { points: whole, faces: mesh.faces };
    const { points, faces: kept } = /fat/u.test(name)
      ? mound(placed, tipOf(bodies.women, side)) : placed;
    const faces = MeshoptSimplifier.simplify(kept, points, 3, 0, 0.0009, ['ErrorAbsolute', 'Prune'])[0];
    return [{ name, place, mesh: { points, faces } }];
  });
  const tips = [tipOf(bodies.women, 1), tipOf(bodies.women, -1)];
  const flat = ({ points, faces }: Mesh): Mesh => ({
    faces,
    points: points.map((z, at) => {
      if (at % 3 !== 2 || z < 0) return z;
      const near = Math.max(...tips.map(([x, y]) => (
        1 - Math.hypot(points[at - 2]! - x * 0.85, points[at - 1]! - y - 0.02) / 0.3)), 0);
      return z - 0.075 * Math.min(1, z / 0.05) * near * near * (3 - 2 * near);
    }),
  });
  return { organs, shaped, flat };
}

import * as THREE from 'three';
import MolecularStructure from '../../../molecular-structure';
import { packCoil } from '../../../scene-layout';
import { atomMesh, type MolecularDisplay } from '../molecule-meshes';
import { metal, part, solid } from './figures';

const INK = '#f4f7ff';
const display: MolecularDisplay = {
  style: 'atoms', hydrogen: false, labels: false, motion: false, selection: null, measured: [],
};
/** A readable solid atom, in the same units as the published coordinates. */
const ATOM = 2.8;

const fit = (brush: CanvasRenderingContext2D, text: string, size: number, wide: number) => {
  let px = size;
  brush.font = `800 ${px}px Inter, system-ui, sans-serif`;
  while (px > 28 && brush.measureText(text).width > wide) {
    px -= 2;
    brush.font = `800 ${px}px Inter, system-ui, sans-serif`;
  }
  return px;
};

function linesOf(brush: CanvasRenderingContext2D, text: string, wide: number) {
  if (brush.measureText(text).width <= wide || !text.includes(' ')) return [text];
  const words = text.split(' ');
  let best = 1;
  let least = Infinity;
  for (let at = 1; at < words.length; at += 1) {
    const left = words.slice(0, at).join(' ');
    const right = words.slice(at).join(' ');
    const span = Math.max(brush.measureText(left).width, brush.measureText(right).width);
    if (span < least) [best, least] = [at, span];
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** The published name, drawn sharp, with no plate under the molecule. */
function caption(name: string, note: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  const measure = canvas.getContext('2d');
  const size = note ? 72 : 96;
  if (measure) measure.font = `800 ${size}px Inter, system-ui, sans-serif`;
  const lines = measure ? linesOf(measure, name, canvas.width * 0.92) : [name];
  canvas.height = note ? 280 : lines.length > 1 ? 240 : 160;
  const brush = canvas.getContext('2d');
  if (brush) {
    const { width, height } = canvas;
    const wide = width * 0.92;
    brush.clearRect(0, 0, width, height);
    brush.textAlign = 'center';
    brush.textBaseline = 'middle';
    brush.fillStyle = INK;
    const px = Math.min(...lines.map((line) => fit(brush, line, size, wide)));
    brush.font = `800 ${px}px Inter, system-ui, sans-serif`;
    const top = note ? 0.32 : lines.length > 1 ? 0.34 : 0.42;
    lines.forEach((line, index) => {
      brush.fillText(line, width / 2, height * top + index * px * 1.15);
    });
    if (note) {
      const notePx = fit(brush, note, 48, wide);
      brush.font = `700 ${notePx}px Inter, system-ui, sans-serif`;
      brush.fillText(note, width / 2, height * 0.78);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The published chain, or a short helix, standing without a pedestal. */
function chainOf(beads: readonly string[], color: string): THREE.Group {
  const coil = new THREE.Group();
  const tones = beads.length ? beads : [color, color, color, color, color, color, color];
  const { places, size } = packCoil(tones.length);
  const points = places.map((place) => new THREE.Vector3(...place));
  const spheres = new THREE.InstancedMesh(
    new THREE.SphereGeometry(size, tones.length > 80 ? 12 : 22, tones.length > 80 ? 8 : 16),
    solid('#ffffff'),
    tones.length,
  );
  const at = new THREE.Matrix4();
  points.forEach((point, index) => {
    spheres.setMatrixAt(index, at.setPosition(point));
    spheres.setColorAt(index, new THREE.Color(tones[index]));
  });
  coil.add(spheres);
  if (points.length > 1) {
    coil.add(part(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points),
        Math.min(points.length * 6, 600),
        size * 0.34,
        8,
      ),
      metal(),
    ));
  }
  const tall = Math.max(...points.map((point) => point.y))
    - Math.min(...points.map((point) => point.y));
  coil.scale.setScalar(1.7 / Math.max(tall, 0.4));
  coil.position.y = 0.22;
  return coil;
}

/** The published atoms, as a solid body, turned so the longest side faces the visitor. */
function bodyOf(model: MolecularStructure, front: boolean): THREE.Group {
  const heavy = model.atoms.filter(({ element }) => element !== 'H');
  const atoms = heavy.length ? heavy : model.atoms;
  const box = new THREE.Box3().setFromPoints(
    atoms.map(({ x, y, z }) => new THREE.Vector3(x, y, z)),
  );
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const axes = [size.x, size.y, size.z].map((length, axis) => ({ length, axis }))
    .sort((a, b) => b.length - a.length);
  const unit = (axis: number) => new THREE.Vector3().setComponent(axis, 1);
  const across = unit(axes[0]!.axis);
  const up = unit(axes[1]!.axis);
  const body = new THREE.Group();
  const mesh = atomMesh(atoms, center, display, atoms.length > 350 ? 10 : 20);
  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  for (let index = 0; index < mesh.count; index += 1) {
    mesh.getMatrixAt(index, matrix);
    matrix.decompose(place, turn, scale);
    mesh.setMatrixAt(index, matrix.compose(place, turn, scale.setScalar(ATOM)));
  }
  mesh.instanceMatrix.needsUpdate = true;
  body.add(mesh);
  body.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(across, up, across.clone().cross(up)).transpose(),
  );
  const wide = Math.max(axes[0]!.length, 1) + ATOM * 2;
  const tall = Math.max(axes[1]!.length, 1) + ATOM * 2;
  const scaleTo = Math.min((front ? 2.2 : 1.92) / wide, (front ? 1.7 : 1.42) / tall);
  const group = new THREE.Group();
  group.add(body);
  group.scale.setScalar(scaleTo);
  group.position.y = front ? 0.28 : 0.24;
  return group;
}

function drop(object: THREE.Object3D): void {
  object.traverse((node) => {
    if (node instanceof THREE.InstancedMesh) node.dispose();
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line)) return;
    node.geometry.dispose();
    const material = node.material;
    if (Array.isArray(material)) material.forEach((one) => one.dispose());
    else material.dispose();
  });
}

/** One peptide in the scene: its published structure, or its chain, and its name. */
export class MoleculeFigure {
  readonly object = new THREE.Group();

  readonly ready: Promise<void>;

  readonly #paper: THREE.CanvasTexture;

  #body: THREE.Object3D;

  #front: boolean;

  #gone = false;

  constructor(
    name: string,
    note: string,
    color: string,
    source: string,
    beads: readonly string[],
    front: boolean,
  ) {
    this.#paper = caption(name, note);
    this.#front = front;
    const label = part(
      new THREE.PlaneGeometry(1.9, note ? 0.52 : 0.36),
      new THREE.MeshBasicMaterial({
        map: this.#paper, transparent: true, depthWrite: false,
      }),
      { at: [0, -0.92, 0] },
    );
    this.#body = chainOf(beads, color);
    this.object.add(this.#body, label);
    this.object.scale.setScalar(front ? 1.08 : 1);
    this.ready = source ? this.#load(source) : Promise.resolve();
  }

  async #load(source: string): Promise<void> {
    try {
      const response = await fetch(source);
      if (!response.ok || this.#gone) return;
      const model = MolecularStructure.read(await response.text());
      if (this.#gone || model.bonds.length < 2) return;
      const next = bodyOf(model, this.#front);
      this.object.remove(this.#body);
      drop(this.#body);
      this.#body = next;
      this.object.add(next);
    } catch {
      // The chain stays when the published structure cannot be read.
    }
  }

  dispose(): void {
    this.#gone = true;
    this.#paper.dispose();
    drop(this.#body);
  }
}

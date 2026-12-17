import * as THREE from 'three';
import type MolecularStructure from '../../../molecular-structure';
import { atomMesh, bondMeshes, type MolecularDisplay } from '../molecule-meshes';

const FOV = 30;
const HALF = Math.tan((FOV * Math.PI) / 360);
/** Above this many atoms the spheres lose facets: a card is small and several turn at once. */
const FINE_ATOMS = 350;
const display: MolecularDisplay = {
  style: 'both', hydrogen: false, labels: false, motion: true, selection: null, measured: [],
};

type Entry = {
  canvas: HTMLCanvasElement; model: MolecularStructure; group: THREE.Group | null;
  size: THREE.Vector3; visible: boolean; spin: number; yaw: number; pitch: number; zoom: number;
  pointer: { x: number; y: number } | null; drawn: number;
};

/**
 * The molecules of a list, drawn by one WebGL context (decision 0026). A browser keeps about
 * sixteen contexts, so a page of cards cannot hold a viewer each: one renderer draws every card in
 * view and copies the picture to the card. The atoms and bonds are those of the molecular viewer.
 */
class MoleculeGallery {
  readonly #renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });

  readonly #scene = new THREE.Scene();

  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 4000);

  readonly #entries = new Map<Element, Entry>();

  readonly #seen: IntersectionObserver;

  readonly #still = window.matchMedia('(prefers-reduced-motion: reduce)');

  #frame = 0;

  #last = performance.now();

  constructor() {
    const key = new THREE.DirectionalLight('#ffffff', 3);
    key.position.set(10, 18, 30);
    const rim = new THREE.DirectionalLight('#4265f9', 2);
    rim.position.set(-20, -5, -12);
    this.#scene.add(new THREE.AmbientLight('#dbeafe', 1.8), key, rim);
    this.#seen = new IntersectionObserver((changes) => changes.forEach((change) => {
      const entry = this.#entries.get(change.target);
      if (!entry) return;
      entry.visible = change.isIntersecting;
      entry.drawn = 0;
      // Only the cards in view hold geometry; a card out of view keeps its last picture.
      if (!entry.visible) this.#empty(entry);
    }), { rootMargin: '80px' });
    this.#animate();
  }

  get empty(): boolean { return this.#entries.size === 0; }

  add(canvas: HTMLCanvasElement, model: MolecularStructure): void {
    const size = new THREE.Box3()
      .setFromPoints(model.atoms.map(({ x, y, z }) => new THREE.Vector3(x, y, z)))
      .getSize(new THREE.Vector3());
    this.#entries.set(canvas, {
      canvas, model, size, group: null, visible: false, spin: 0, yaw: 0, pitch: 0, zoom: 1, pointer: null, drawn: 0,
    });
    this.#seen.observe(canvas);
  }

  /** The pointer over a card, from -1 to 1 on each side, or null when it left. */
  point(canvas: HTMLCanvasElement, pointer: Entry['pointer']): void {
    const entry = this.#entries.get(canvas);
    if (entry) entry.pointer = pointer;
  }

  remove(canvas: HTMLCanvasElement): void {
    const entry = this.#entries.get(canvas);
    if (entry) this.#empty(entry);
    this.#seen.unobserve(canvas);
    this.#entries.delete(canvas);
  }

  dispose(): void {
    cancelAnimationFrame(this.#frame);
    this.#seen.disconnect();
    this.#entries.forEach((entry) => this.#empty(entry));
    this.#renderer.dispose();
  }

  #empty(entry: Entry): void {
    entry.group?.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    });
    entry.group?.removeFromParent();
    entry.group = null;
  }

  /** The molecule lying along the card: its longest side across, its thinnest towards the eye. */
  #fill(entry: Entry): THREE.Group {
    const { model, size } = entry;
    const heavy = model.atoms.filter(({ element }) => element !== 'H');
    const atoms = heavy.length ? heavy : model.atoms;
    const center = new THREE.Box3()
      .setFromPoints(atoms.map(({ x, y, z }) => new THREE.Vector3(x, y, z)))
      .getCenter(new THREE.Vector3());
    const axes = [size.x, size.y, size.z].map((length, axis) => ({ length, axis }))
      .sort((a, b) => b.length - a.length);
    const unit = (axis: number) => new THREE.Vector3().setComponent(axis, 1);
    const across = unit(axes[0]!.axis);
    const up = unit(axes[1]!.axis);
    const body = new THREE.Group();
    body.add(
      atomMesh(atoms, center, display, atoms.length > FINE_ATOMS ? 8 : 18),
      ...bondMeshes(model, center, display, new Set(atoms.map(({ id }) => id))),
    );
    body.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(across, up, across.clone().cross(up)).transpose(),
    );
    const group = new THREE.Group();
    group.add(body);
    entry.group = group;
    return group;
  }

  #animate = () => {
    this.#frame = requestAnimationFrame(this.#animate);
    const now = performance.now();
    const step = Math.min((now - this.#last) / 1000, 0.1);
    this.#last = now;
    if (document.hidden) return;
    this.#entries.forEach((entry) => {
      if (!entry.visible) return;
      const { pointer } = entry;
      // With reduced motion a card is drawn once and stays.
      if (this.#still.matches && entry.drawn) return;
      const ease = Math.min(1, step * 6);
      entry.spin += step * (pointer ? 0 : 0.35);
      entry.yaw += ((pointer ? pointer.x * 1.1 : Math.sin(now / 2600) * 0.28) - entry.yaw) * ease;
      entry.pitch += ((pointer ? pointer.y * 0.9 : 0) - entry.pitch) * ease;
      entry.zoom += ((pointer ? 0.78 : 1) - entry.zoom) * ease;
      // A card nobody points at needs half of the frames.
      if (!pointer && entry.drawn && now - entry.drawn < 30) return;
      this.#draw(entry);
      entry.drawn = now;
    });
  };

  #draw(entry: Entry): void {
    const { canvas, size } = entry;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    const brush = canvas.getContext('2d');
    if (!brush || !width || !height || this.#renderer.getContext().isContextLost()) return;
    const group = entry.group ?? this.#fill(entry);
    group.rotation.set(entry.spin + entry.pitch, entry.yaw, 0, 'YXZ');
    const [long = 1, middle = 1] = size.toArray().sort((a, b) => b - a);
    this.#camera.aspect = width / height;
    const away = Math.max(long / 2 / (HALF * this.#camera.aspect), middle / 2 / HALF);
    this.#camera.position.set(0, 0, Math.max(away * 1.02 + middle * 0.3, 6) * entry.zoom);
    this.#camera.updateProjectionMatrix();
    const canvasSize = this.#renderer.getSize(new THREE.Vector2());
    if (canvasSize.x !== width || canvasSize.y !== height) this.#renderer.setSize(width, height, false);
    this.#scene.add(group);
    this.#renderer.render(this.#scene, this.#camera);
    group.removeFromParent();
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    brush.clearRect(0, 0, width, height);
    brush.drawImage(this.#renderer.domElement, 0, 0);
  }
}

let shared: MoleculeGallery | null = null;

/** Puts a molecule on a card. Throws when the browser has no WebGL. */
export default function hangMolecule(canvas: HTMLCanvasElement, model: MolecularStructure) {
  shared ??= new MoleculeGallery();
  const gallery = shared;
  gallery.add(canvas, model);
  return {
    point: (pointer: { x: number; y: number } | null) => gallery.point(canvas, pointer),
    remove: () => {
      gallery.remove(canvas);
      if (!gallery.empty) return;
      gallery.dispose();
      if (shared === gallery) shared = null;
    },
  };
}

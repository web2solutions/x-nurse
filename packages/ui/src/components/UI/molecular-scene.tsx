import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type MolecularStructure from '../../molecular-structure';

export type MolecularSelection = { kind: 'atom' | 'bond'; id: number } | null;
export type MolecularDisplay = {
  style: 'both' | 'atoms' | 'bonds'; hydrogen: boolean; labels: boolean; motion: boolean;
  selection: MolecularSelection; measured: number[];
};

const colors: Record<string, string> = {
  C: '#94a3b8', H: '#f1f5f9', N: '#4265f9', O: '#f43f5e', S: '#facc15',
  P: '#fb923c', Cu: '#d49467', F: '#34d399', Cl: '#34d399',
};

/** Above this many atoms a canvas per label freezes the page, so labels stay off. */
const labelAtomLimit = 80;

/** Browser rendering boundary. Scientific state stays in the immutable source model. */
export default class MolecularScene {
  readonly #renderer: THREE.WebGLRenderer;

  readonly #scene = new THREE.Scene();

  readonly #camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);

  readonly #group = new THREE.Group();

  readonly #controls: OrbitControls;

  readonly #resize: ResizeObserver;

  readonly #visibility: IntersectionObserver;

  readonly #raycaster = new THREE.Raycaster();

  readonly #center: THREE.Vector3;

  readonly #view = new THREE.Vector3(0, 0, 1);

  #span = 8;

  #distance = 8;

  #opened = false;

  #frame = 0;

  #visible = true;

  #disposed = false;

  #dirty = true;

  #down = { x: 0, y: 0 };

  #frames = 0;

  #sample = performance.now();

  #display: MolecularDisplay;

  constructor(
    private readonly host: HTMLDivElement,
    private readonly model: MolecularStructure,
    display: MolecularDisplay,
    private readonly onSelect: (selection: MolecularSelection) => void,
    private readonly onFps: (fps: number) => void,
  ) {
    this.#display = display;
    const release: (() => void)[] = [];
    try {
      this.#renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      release.push(() => { this.#renderer.dispose(); this.#renderer.domElement.remove(); });
      this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.#renderer.setClearColor('#0b1220', 0);
      this.#renderer.domElement.setAttribute('aria-hidden', 'true');
      this.host.append(this.#renderer.domElement);
      const bounds = new THREE.Box3().setFromPoints(model.atoms.map(
        (a) => new THREE.Vector3(a.x, a.y, a.z),
      ));
      this.#center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const lengths = [size.x, size.y, size.z];
      const shortest = lengths.indexOf(Math.min(...lengths));
      this.#view.set(shortest === 0 ? 1 : 0, shortest === 1 ? 1 : 0, shortest === 2 ? 1 : 0);
      const across = lengths.filter((_, index) => index !== shortest);
      this.#span = Math.max(across[0] ?? 0, across[1] ?? 0, 1);
      this.#distance = this.#frameDistance();
      this.#scene.add(new THREE.AmbientLight('#dbeafe', 1.8));
      const key = new THREE.DirectionalLight('#ffffff', 3);
      key.position.set(10, 18, 30);
      this.#scene.add(key);
      const rim = new THREE.DirectionalLight('#4265f9', 2);
      rim.position.set(-20, -5, -12);
      this.#scene.add(rim, this.#group);
      this.#controls = new OrbitControls(this.#camera, this.#renderer.domElement);
      release.push(() => this.#controls.dispose());
      this.#controls.enableDamping = true;
      this.#controls.dampingFactor = 0.1;
      this.#controls.minDistance = 2;
      this.#controls.maxDistance = this.#distance * 3;
      this.#controls.autoRotateSpeed = 0.65;
      this.#controls.addEventListener('change', this.#invalidate);
      this.#renderer.domElement.addEventListener('pointerdown', this.#pointerDown);
      this.#renderer.domElement.addEventListener('pointerup', this.#pointerUp);
      this.#renderer.domElement.addEventListener('webglcontextlost', this.#contextLost);
      this.#resize = new ResizeObserver(this.#fit);
      release.push(() => this.#resize.disconnect());
      this.#resize.observe(host);
      this.#visibility = new IntersectionObserver((entries) => {
        // A delivery can contain both exit and re-entry; the latest observation wins.
        entries.forEach((entry) => {
          if (entry.target !== host) return;
          this.#visible = entry.isIntersecting;
          if (this.#visible) this.#dirty = true;
        });
      });
      release.push(() => this.#visibility.disconnect());
      this.#visibility.observe(host);
      this.center();
      this.update(display);
      this.#fit();
      this.#animate();
    } catch (error) {
      this.#disposed = true;
      cancelAnimationFrame(this.#frame);
      this.#clear();
      release.reverse().forEach((dispose) => dispose());
      throw error;
    }
  }

  #contextLost = (event: Event) => {
    event.preventDefault();
    this.#visible = false;
    this.onFps(0);
    this.host.dispatchEvent(new CustomEvent('molecular-render-error'));
  };

  #pointerDown = (event: PointerEvent) => { this.#down = { x: event.clientX, y: event.clientY }; };

  #pointerUp = (event: PointerEvent) => {
    if (Math.hypot(event.clientX - this.#down.x, event.clientY - this.#down.y) > 5) return;
    const rect = this.#renderer.domElement.getBoundingClientRect();
    this.#raycaster.setFromCamera(new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    ), this.#camera);
    const hit = this.#raycaster.intersectObjects(this.#group.children, false).find((item) => {
      const kind = item.object.userData.kind;
      return kind === 'atom' || kind === 'bond';
    });
    if (!hit) return;
    const data = hit.object.userData as { kind: 'atom' | 'bond'; id?: number; ids?: number[] };
    const id = data.ids ? data.ids[hit.instanceId ?? -1] : data.id;
    if (typeof id === 'number') this.onSelect({ kind: data.kind, id });
  };

  /** Distance that puts the chain across about two thirds of the shorter side. */
  #frameDistance(): number {
    const half = (35 * Math.PI) / 360;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    const aspect = width > 0 && height > width ? width / height : 1;
    return Math.max((this.#span * 3) / (4 * Math.tan(half) * aspect), 8);
  }

  #fit = () => {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (!width || !height) return;
    this.#camera.aspect = width / height;
    this.#renderer.setSize(width, height);
    if (!this.#opened) {
      this.#opened = true;
      this.center();
      return;
    }
    this.#camera.updateProjectionMatrix();
    this.#dirty = true;
  };

  #invalidate = () => { this.#dirty = true; };

  #draw(): void {
    if (this.#disposed || this.#renderer.getContext().isContextLost()) return;
    this.#renderer.render(this.#scene, this.#camera);
    this.#frames += 1;
    this.#dirty = false;
  }

  #animate = () => {
    if (this.#disposed) return;
    if (this.#visible && !document.hidden) {
      this.#controls.autoRotate = this.#display.motion;
      this.#controls.update();
      if (this.#dirty || this.#display.motion) {
        this.#draw();
      }
    }
    const now = performance.now();
    if (now - this.#sample >= 1000) {
      this.onFps(Math.round(this.#frames * 1000 / (now - this.#sample)));
      this.#sample = now;
      this.#frames = 0;
    }
    this.#frame = requestAnimationFrame(this.#animate);
  };

  center(): void {
    this.#distance = this.#frameDistance();
    this.#controls.maxDistance = this.#distance * 3;
    const alongY = this.#view.y === 1;
    this.#camera.up.set(0, alongY ? 0 : 1, alongY ? 1 : 0);
    this.#camera.position.copy(this.#view).multiplyScalar(this.#distance);
    this.#controls.target.set(0, 0, 0);
    this.#camera.lookAt(0, 0, 0);
    this.#camera.far = Math.max(2000, this.#distance * 8);
    this.#camera.updateProjectionMatrix();
    this.#controls.update();
    this.#dirty = true;
  }

  navigate(action: 'left' | 'right' | 'up' | 'down' | 'in' | 'out'): void {
    const offset = this.#camera.position.clone().sub(this.#controls.target);
    if (action === 'in' || action === 'out') offset.multiplyScalar(action === 'in' ? 0.85 : 1.15);
    else offset.applyAxisAngle(
      new THREE.Vector3(action === 'up' || action === 'down' ? 1 : 0,
        action === 'left' || action === 'right' ? 1 : 0, 0),
      action === 'left' || action === 'up' ? 0.2 : -0.2,
    );
    offset.clampLength(2, this.#distance * 3);
    this.#camera.position.copy(this.#controls.target).add(offset);
    this.#controls.update();
  }

  pan(horizontal: number, vertical: number): void {
    const delta = new THREE.Vector3(horizontal, vertical, 0)
      .applyQuaternion(this.#camera.quaternion)
      .multiplyScalar(this.#camera.position.distanceTo(this.#controls.target) * 0.05);
    this.#camera.position.add(delta);
    this.#controls.target.add(delta);
    this.#controls.update();
  }

  #clear(): void {
    this.#group.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite || object instanceof THREE.Line) {
        object.geometry?.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
          material.dispose();
        });
      }
    });
    this.#group.clear();
  }

  /** One sphere for every visible atom. A mesh per atom stalls a published protein. */
  #placeAtoms(visible: MolecularStructure['atoms'], display: MolecularDisplay): void {
    if (!visible.length) return;
    const geometry = new THREE.SphereGeometry(1, 16, 12);
    const material = new THREE.MeshStandardMaterial({
      color: '#ffffff', metalness: 0.12, roughness: 0.3,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, visible.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const grow = display.style === 'atoms' ? 1.8 : 1;
    const ids = visible.map((atom, index) => {
      const selected = (display.selection?.kind === 'atom' && display.selection.id === atom.id)
        || display.measured.includes(atom.id);
      const radius = (atom.element === 'H' ? 0.2 : 0.36) * grow;
      dummy.position.set(atom.x, atom.y, atom.z).sub(this.#center);
      dummy.scale.setScalar(radius);
      dummy.quaternion.identity();
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      color.set(selected ? '#38bdf8' : colors[atom.element] ?? '#c084fc');
      mesh.setColorAt(index, color);
      return atom.id;
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.userData = { kind: 'atom', ids };
    this.#group.add(mesh);
  }

  /** One cylinder mesh for every stick. Aromatic order keeps a dashed line beside it. */
  #placeBonds(display: MolecularDisplay, present: Set<number>): void {
    const up = new THREE.Vector3(0, 1, 0);
    const dummy = new THREE.Object3D();
    const sticks: { id: number; matrix: THREE.Matrix4; selected: boolean }[] = [];
    this.model.bonds.forEach((bond) => {
      if (!present.has(bond.from) || !present.has(bond.to)) return;
      const a = this.model.atoms[bond.from - 1];
      const b = this.model.atoms[bond.to - 1];
      if (!a || !b) return;
      const start = new THREE.Vector3(a.x, a.y, a.z).sub(this.#center);
      const end = new THREE.Vector3(b.x, b.y, b.z).sub(this.#center);
      const direction = end.clone().sub(start);
      const length = direction.length();
      if (length < 0.0001) return;
      const unit = direction.clone().normalize();
      const selected = display.selection?.kind === 'bond' && display.selection.id === bond.id;
      const count = bond.order === 4 ? 1 : bond.order;
      const axis = Math.abs(unit.z) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const perpendicular = unit.clone().cross(axis).normalize();
      for (let index = 0; index < count; index += 1) {
        dummy.position.copy(start).add(end).multiplyScalar(0.5)
          .addScaledVector(perpendicular, (index - (count - 1) / 2) * 0.22);
        dummy.quaternion.setFromUnitVectors(up, unit);
        dummy.scale.set(1, length, 1);
        dummy.updateMatrix();
        sticks.push({ id: bond.id, matrix: dummy.matrix.clone(), selected });
      }
      if (bond.order !== 4) return;
      const dashed = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        start.clone().addScaledVector(perpendicular, 0.22),
        end.clone().addScaledVector(perpendicular, 0.22),
      ]), new THREE.LineDashedMaterial({
        color: selected ? '#38bdf8' : '#a5b4cc', dashSize: 0.18, gapSize: 0.12,
      }));
      dashed.computeLineDistances();
      dashed.userData = { kind: 'bond', id: bond.id };
      this.#group.add(dashed);
    });
    if (!sticks.length) return;
    const geometry = new THREE.CylinderGeometry(0.095, 0.095, 1, 8);
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    const mesh = new THREE.InstancedMesh(geometry, material, sticks.length);
    const color = new THREE.Color();
    const ids = sticks.map((stick, index) => {
      mesh.setMatrixAt(index, stick.matrix);
      color.set(stick.selected ? '#38bdf8' : '#a5b4cc');
      mesh.setColorAt(index, color);
      return stick.id;
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.userData = { kind: 'bond', ids };
    this.#group.add(mesh);
  }

  update(display: MolecularDisplay): void {
    this.#display = display;
    this.#dirty = true;
    this.#clear();
    const visible = this.model.atoms.filter((atom) => display.hydrogen || atom.element !== 'H');
    const present = new Set(visible.map((atom) => atom.id));
    if (display.style !== 'bonds') this.#placeAtoms(visible, display);
    if (display.labels && this.model.atoms.length <= labelAtomLimit) {
      visible.forEach((atom) => {
        this.#label(`${atom.element}${atom.id}`,
          new THREE.Vector3(atom.x, atom.y, atom.z).sub(this.#center));
      });
    }
    if (display.style !== 'atoms') this.#placeBonds(display, present);
    const measured = display.measured.filter((id) => Number.isInteger(id)
      && id > 0 && id <= this.model.atoms.length);
    if (measured.length === 2) {
      const points = measured.map((id) => this.model.atoms[id - 1])
        .map((atom) => new THREE.Vector3(atom.x, atom.y, atom.z).sub(this.#center));
      this.#group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: '#38bdf8' })));
    }
    // A deliberate display change produces a frame even just outside the viewport.
    // Continuous rendering still pauses offscreen and when the molecule is at rest.
    this.#draw();
  }

  #label(text: string, position: THREE.Vector3): void {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#f8fafc';
    context.font = 'bold 24px sans-serif';
    context.textAlign = 'center';
    context.fillText(text, 64, 40);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
    sprite.position.copy(position).add(new THREE.Vector3(0, 0.65, 0));
    sprite.scale.set(1.8, 0.9, 1);
    this.#group.add(sprite);
  }

  dispose(): void {
    this.#disposed = true;
    cancelAnimationFrame(this.#frame);
    this.#resize.disconnect();
    this.#visibility.disconnect();
    this.#controls.removeEventListener('change', this.#invalidate);
    this.#controls.dispose();
    this.#renderer.domElement.removeEventListener('pointerdown', this.#pointerDown);
    this.#renderer.domElement.removeEventListener('pointerup', this.#pointerUp);
    this.#renderer.domElement.removeEventListener('webglcontextlost', this.#contextLost);
    this.#clear();
    this.#scene.traverse((object) => {
      if (object instanceof THREE.Line) { object.geometry.dispose(); (object.material as THREE.Material).dispose(); }
    });
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
  }
}

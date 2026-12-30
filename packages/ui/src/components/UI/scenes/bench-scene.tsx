import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  arrival, benchActs, benchSeats, frameDistance, frameSpot,
  type BenchAct, type BenchAnchor, type BenchSeat, type BenchSpec, type Spot,
} from '../../../bench-layout';
import domainFigure, {
  capsule, lathe, part, solid,
} from './figures';
import foodPiece, { vesselPiece } from './food-pieces';
import {
  blister, disc, dumbbell, kettlebell, steelBar,
} from './gear-pieces';
import PackPiece from './pack-pieces';

const FOV = 30;
const NEAR = 10.4;
const HEIGHT = 4.7;
const LOOK = new THREE.Vector3(0, 0.95, 0);
const FLOOR = -0.24;
/** Seconds an object takes to arrive, and until every object of a group is in place. */
const FALL = 0.85;
const SETTLED = 2.4;
/** A frame above this many seconds is slow, and this many seconds of them in a row are too many. */
const SLOW = 0.05;
const PATIENCE = 1.2;
/** A picture that costs less than this many milliseconds was held back by the browser. */
const CHEAP = 30;
/** The first seconds compile the shaders and hydrate the page: they say nothing about the machine. */
const WARM = 2;

type Triple = readonly [number, number, number];
type Mover = {
  object: THREE.Object3D; home: THREE.Vector3; from: THREE.Vector3; wait: number; floats: boolean;
};
type Tag = { anchor: BenchAnchor; owner: THREE.Object3D; at: THREE.Vector3 };
type Group = { root: THREE.Group; movers: Mover[]; tags: Tag[]; age: number };

/** Where a group stands: the chosen one in front, the others behind it, to each side. */
const slots: readonly { at: THREE.Vector3; size: number }[] = [
  { at: new THREE.Vector3(0, 0, 0), size: 1 },
  { at: new THREE.Vector3(2.75, 0, -5.6), size: 0.82 },
  { at: new THREE.Vector3(-2.5, 0, -6.2), size: 0.8 },
];

const seats: Record<BenchSeat, { at: readonly [x: number, z: number]; size: number }> = {
  main: { at: [-0.62, 0.42], size: 0.92 },
  side: { at: [0.62, -0.66], size: 0.72 },
  grain: { at: [0.78, 0.5], size: 0.68 },
  egg: { at: [-0.42, -0.86], size: 0.62 },
  slice: { at: [0.06, 1.2], size: 0.4 },
  fat: { at: [0.12, -0.12], size: 0.5 },
};

export type BenchHandlers = {
  /** Where each labeled object of the chosen group is in the frame, on every picture. */
  onSpots: (spots: ReadonlyMap<BenchAnchor, Spot>) => void;
  /** The scene cannot go on: the still takes its place. */
  onLost: () => void;
};

/**
 * The scene that opens the home page (005/FR-051, decision 0085). Three groups share one floor:
 * food, compounds, and training. It is born finished; objects move only after a choice, a pointer,
 * or while it idles, and nothing is drawn when nothing moves.
 */
export default class BenchScene {
  readonly #renderer: THREE.WebGLRenderer;

  readonly #scene = new THREE.Scene();

  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);

  readonly #fog = new THREE.Fog('#0b1220', NEAR + 0.9, NEAR + 11);

  readonly #rim = new THREE.DirectionalLight('#ffffff', 2.2);

  readonly #shade = new THREE.ShadowMaterial({ opacity: 0.45 });

  readonly #environment: THREE.Texture;

  readonly #resize: ResizeObserver;

  readonly #groups: Record<BenchAct, Group>;

  readonly #accent = new THREE.Color('#6ee7b7');

  readonly #papers: PackPiece[] = [];

  #act: BenchAct;

  #idle = false;

  #frame = 0;

  #last = 0;

  /** The seconds the scene has idled, and those left to draw after the last change. */
  #seconds = 0;

  #awake = 0;

  #spin = 0;

  #drag: number | null = null;

  #pointer = { x: 0, y: 0 };

  #slow = 0;

  #warm = 0;

  #light = false;

  constructor(
    private readonly host: HTMLElement,
    spec: BenchSpec,
    act: BenchAct,
    private readonly handlers: BenchHandlers,
    keeps = false,
  ) {
    this.#act = act;
    this.#renderer = new THREE.WebGLRenderer({
      antialias: true, alpha: true, preserveDrawingBuffer: keeps,
    });
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#renderer.toneMapping = THREE.NeutralToneMapping;
    this.#renderer.toneMappingExposure = 1.02;
    const canvas = this.#renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.touchAction = 'pan-y';
    canvas.style.cursor = 'grab';
    host.append(canvas);
    const generator = new THREE.PMREMGenerator(this.#renderer);
    const room = new RoomEnvironment();
    this.#environment = generator.fromScene(room, 0.04).texture;
    room.dispose();
    generator.dispose();
    this.#scene.environment = this.#environment;
    this.#scene.environmentIntensity = 0.42;
    this.#scene.fog = this.#fog;
    this.#lamps();
    this.#groups = { eat: this.#eat(spec), take: this.#take(spec), train: this.#train() };
    benchActs.forEach((one) => {
      const { root } = this.#groups[one];
      const slot = this.#slotOf(one);
      root.position.copy(slot.at);
      root.scale.setScalar(slot.size);
      this.#scene.add(root);
    });
    this.#camera.position.set(0, HEIGHT, NEAR);
    canvas.addEventListener('pointerdown', this.#down);
    canvas.addEventListener('webglcontextlost', this.#lost);
    window.addEventListener('pointermove', this.#move);
    window.addEventListener('pointerup', this.#up);
    window.addEventListener('pointercancel', this.#up);
    this.paint();
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(host);
    this.#fit();
  }

  /** Brings a group to the front, and its objects back to their places. */
  choose(act: BenchAct): void {
    if (act === this.#act) return;
    this.#act = act;
    this.#spin = 0;
    this.#groups[act].age = 0;
    this.#wake(SETTLED);
  }

  /** A slow sway while nobody touches the scene (005/FR-055). */
  idle(on: boolean): void {
    this.#idle = on;
    this.#wake();
  }

  /** Reads the colors of the page again: its background is the distance of the scene. */
  paint(): void {
    const style = getComputedStyle(this.host);
    const color = style.getPropertyValue('--color-background').trim();
    if (/^#[\da-f]{6}$/iu.test(color)) this.#fog.color.set(color);
    const { l } = this.#fog.color.getHSL({ h: 0, s: 0, l: 0 });
    this.#shade.opacity = l > 0.5 ? 0.2 : 0.45;
    this.#wake();
  }

  dispose(): void {
    cancelAnimationFrame(this.#frame);
    this.#resize.disconnect();
    window.removeEventListener('pointermove', this.#move);
    window.removeEventListener('pointerup', this.#up);
    window.removeEventListener('pointercancel', this.#up);
    this.#papers.forEach((piece) => piece.dispose());
    this.#scene.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (!(node instanceof THREE.Mesh)) return;
      const { geometry, material } = node as THREE.Mesh;
      geometry.dispose();
      [material].flat().forEach((one) => one.dispose());
    });
    this.#environment.dispose();
    this.#renderer.dispose();
    // Giving the context back loses it on purpose: that is no failure to report.
    this.#renderer.domElement.removeEventListener('webglcontextlost', this.#lost);
    this.#renderer.forceContextLoss();
    this.#renderer.domElement.remove();
  }

  #slotOf(act: BenchAct) {
    const step = benchActs.indexOf(act) - benchActs.indexOf(this.#act) + benchActs.length;
    return slots[step % benchActs.length]!;
  }

  #lamps(): void {
    const sun = new THREE.DirectionalLight('#fff0d8', 2.3);
    sun.position.set(-4.5, 7, 4.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 6;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, {
      left: -8, right: 8, top: 8, bottom: -8,
    });
    this.#rim.position.set(5, 3.4, -6);
    const floor = part(new THREE.PlaneGeometry(60, 60), this.#shade, {
      at: [0, FLOOR, 0], turn: [-Math.PI / 2, 0, 0],
    });
    floor.receiveShadow = true;
    this.#scene.add(sun, this.#rim, floor);
  }

  static #group(): Group {
    return {
      root: new THREE.Group(), movers: [], tags: [], age: SETTLED,
    };
  }

  /** Places an object, and says from where and when it arrives. */
  static #put<T extends THREE.Object3D>(
    { root, movers }: Group,
    object: T,
    home: Triple,
    from: Triple,
    wait: number,
    floats = false,
  ): T {
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mesh = node as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    object.position.set(...home);
    root.add(object);
    movers.push({
      object, home: new THREE.Vector3(...home), from: new THREE.Vector3(...from), wait, floats,
    });
    return object;
  }

  static #tag({ tags }: Group, anchor: BenchAnchor, owner: THREE.Object3D, at: Triple): void {
    tags.push({ anchor, owner, at: new THREE.Vector3(...at) });
  }

  #eat({ plate: served }: BenchSpec): Group {
    const group = BenchScene.#group();
    const put = BenchScene.#put.bind(null, group);
    put(part(lathe([
      [0, -0.2], [1.1, -0.2], [1.2, -0.17], [1.75, -0.03], [2.04, 0.1], [2.09, 0.14], [2.07, 0.17],
      [1.98, 0.155], [1.72, 0.06], [1.6, 0.015], [1.48, 0], [0, 0],
    ], 96), solid('#ece6d8', { roughness: 0.22, clearcoat: 1, side: THREE.DoubleSide })), [0, 0, 0], [0, 0, 0], 0);
    const spots: Partial<Record<BenchSeat, readonly [BenchAnchor, Triple]>> = {
      main: ['main', [-1.05, 0.55, 0.35]],
      side: ['side', [0.45, 1, 0]],
      egg: ['egg', [-0.6, 0.75, -0.3]],
    };
    benchSeats.forEach((seat, index) => {
      const shape = served[seat];
      if (!shape) return;
      const { at: [x, z], size } = seats[seat];
      const food = put(foodPiece(shape, size), [x, 0.02, z], [x, 2.1, z], 0.1 + index * 0.12);
      const spot = spots[seat];
      if (spot) BenchScene.#tag(group, spot[0], food, spot[1]);
    });
    put(vesselPiece({ kind: 'glass', tone: '#f59a23' }), [2.45, -0.2, -0.9], [2.45, 2.4, -0.9], 0.5)
      .scale.setScalar(1.25);
    put(foodPiece('strawberry', 0.62), [-2.5, -0.2, 0.9], [-2.5, 2.4, 0.9], 0.75);
    put(foodPiece('orange', 0.6), [2.45, -0.2, 0.95], [2.45, 2.4, 0.95], 0.85);
    return group;
  }

  #take({ vial: label }: BenchSpec): Group {
    const group = BenchScene.#group();
    const put = BenchScene.#put.bind(null, group);
    const chain = put(domainFigure('peptide', '#38bdf8'), [0, 2.3, -0.7], [-5, 2.3, -0.7], 0.1, true);
    chain.scale.setScalar(1.12);
    const pack = new PackPiece({
      kind: 'pack', color: '#38bdf8', form: 'vial', label, beads: [],
    });
    this.#papers.push(pack);
    const box = new THREE.Box3().setFromObject(pack.object);
    pack.object.position.y -= box.min.y;
    const vial = put(new THREE.Group().add(pack.object), [-0.95, FLOOR, 0.35], [-0.95, 3, 0.35], 0.2);
    vial.scale.setScalar(1.9 / (box.max.y - box.min.y));
    const standing = (figure: THREE.Group, height: number, size: number) => {
      figure.position.setY(height);
      const root = new THREE.Group().add(figure);
      root.scale.setScalar(size);
      return root;
    };
    const jar = put(standing(domainFigure('supplement', '#34d399'), 0.95, 0.86), [0.95, FLOOR, -0.1], [0.95, 3, -0.1], 0.35);
    put(standing(domainFigure('steroid', '#e39bff'), 1, 0.66), [2.35, FLOOR, 0.3], [2.35, 3, 0.3], 0.5);
    ([
      [-0.1, 1.25, 1.5], [0.42, 1.45, 0.4], [-2, 0.9, 0.9], [-1.75, 1.25, 2.6],
    ] as const).forEach(([x, z, turn], index) => {
      const pill = capsule(index % 2 ? '#34d399' : '#818cf8', { turn: [Math.PI / 2, 0, turn] });
      put(new THREE.Group().add(pill), [x, -0.06, z], [x, 2.6, z], 0.55 + index * 0.09);
    });
    const strip = put(blister('#f59e0b'), [1.75, -0.12, 1.5], [1.75, 2.4, 1.5], 0.7);
    strip.rotation.set(0.12, -0.35, 0);
    BenchScene.#tag(group, 'vial', vial, [-1.0, 1.05, 0]);
    BenchScene.#tag(group, 'jar', jar, [0.9, 2.05, 0]);
    BenchScene.#tag(group, 'blister', strip, [0.35, -0.7, 0.2]);
    return group;
  }

  #train(): Group {
    const group = BenchScene.#group();
    const put = BenchScene.#put.bind(null, group);
    const bar = put(steelBar(5.4), [0, 0.86, -0.5], [0, 0.86, -0.5], 0);
    ([[1.08, 0.24, '#fb923c'], [0.92, 0.2, '#2f6fed'], [0.7, 0.17, '#e2e8f0']] as const)
      .forEach(([radius, width, color], index) => [-1, 1].forEach((side) => {
        const x = side * (1.52 + index * 0.27);
        put(disc(radius, width, color), [x, 0.86, -0.5], [x + side * 3, 0.86, -0.5], 0.15 + index * 0.16);
      }));
    const pair = put(dumbbell('#25324f'), [-0.75, 0.04, 1.15], [-0.75, 2.6, 1.15], 0.6);
    pair.rotation.y = 0.35;
    const bell = put(kettlebell('#fb923c'), [0.85, FLOOR, 1.1], [0.85, 2.6, 1.1], 0.75);
    BenchScene.#tag(group, 'bar', bar, [0, 0.4, 0]);
    BenchScene.#tag(group, 'kettle', bell, [1.15, 0.6, 0]);
    BenchScene.#tag(group, 'dumbbell', pair, [-0.55, -0.55, 0.2]);
    return group;
  }

  readonly #down = (event: PointerEvent): void => { this.#drag = event.clientX; };

  readonly #up = (): void => { this.#drag = null; };

  readonly #move = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') {
      this.#pointer = {
        x: event.clientX / window.innerWidth - 0.5, y: event.clientY / window.innerHeight - 0.5,
      };
    }
    if (this.#drag !== null) {
      this.#spin += (event.clientX - this.#drag) * 0.008;
      this.#drag = event.clientX;
    }
    this.#wake(0.8);
  };

  readonly #lost = (event: Event): void => {
    event.preventDefault();
    this.handlers.onLost();
  };

  #fit(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.#renderer.setSize(width, height);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    // A box of another shape shows the scene in place, without a travel of the camera.
    this.#aim(1);
    this.#draw(0);
  }

  /** Keeps drawing for some seconds, or once. */
  #wake(seconds = 0): void {
    this.#awake = Math.max(this.#awake, seconds);
    if (this.#frame) return;
    this.#last = performance.now();
    this.#frame = requestAnimationFrame(this.#tick);
  }

  readonly #tick = (now: number): void => {
    this.#frame = 0;
    const real = (now - this.#last) / 1000;
    this.#last = now;
    const step = Math.min(SLOW, real);
    this.#awake = Math.max(0, this.#awake - step);
    this.#draw(step);
    if (!this.#idle && this.#awake === 0) return;
    this.#frame = requestAnimationFrame(this.#tick);
    this.#weigh(real);
  };

  /** A slow machine gets a lighter scene; one that is still slow gets the still. */
  #weigh(real: number): void {
    if (real >= 1) return;
    this.#warm += real;
    if (this.#warm < WARM) return;
    this.#slow = real > SLOW ? this.#slow + real : 0;
    if (this.#slow < PATIENCE) return;
    this.#slow = 0;
    this.#warm = 0;
    if (this.#cost() < CHEAP) return;
    if (this.#light) {
      this.handlers.onLost();
      return;
    }
    this.#light = true;
    this.#renderer.shadowMap.enabled = false;
    this.#renderer.setPixelRatio(1);
    this.#fit();
  }

  /** Milliseconds of one picture until the graphics card is done: reading a pixel waits for it. */
  #cost(): number {
    const context = this.#renderer.getContext();
    const pixel = new Uint8Array(4);
    const read = () => context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
    read();
    const from = performance.now();
    this.#renderer.render(this.#scene, this.#camera);
    read();
    return performance.now() - from;
  }

  #aim(rate: number): void {
    const far = frameDistance(NEAR, this.#camera.aspect);
    const lift = HEIGHT * (far / NEAR);
    this.#camera.position.lerp(
      new THREE.Vector3(this.#pointer.x * 1.1, lift - this.#pointer.y * 0.6, far),
      rate,
    );
    this.#camera.lookAt(LOOK);
    this.#fog.near = far + 0.9;
    this.#fog.far = far + 11;
  }

  #draw(step: number): void {
    if (this.#idle) this.#seconds += step;
    this.#aim(Math.min(1, step * 3));
    const chosen = getComputedStyle(this.host).getPropertyValue('--act').trim();
    if (/^#[\da-f]{6}$/iu.test(chosen)) this.#accent.set(chosen);
    this.#rim.color.lerp(this.#accent, step === 0 ? 1 : Math.min(1, step * 3));
    const rate = Math.min(1, step * 3.6);
    benchActs.forEach((act) => {
      const group = this.#groups[act];
      const slot = this.#slotOf(act);
      const front = act === this.#act;
      const sway = front ? Math.sin(this.#seconds * 0.35) * 0.16 + this.#spin : 0;
      group.root.position.lerp(slot.at, rate);
      group.root.scale.setScalar(THREE.MathUtils.lerp(group.root.scale.x, slot.size, rate));
      group.root.rotation.y = THREE.MathUtils.lerp(group.root.rotation.y, sway, rate);
      group.age += step;
      group.movers.forEach(({
        object, home, from, wait, floats,
      }) => {
        object.position.lerpVectors(from, home, arrival((group.age - wait) / FALL));
        if (!floats) return;
        object.position.y += Math.sin(this.#seconds * 1.1) * 0.09;
        object.rotation.x = this.#seconds * 0.25;
      });
    });
    this.#renderer.render(this.#scene, this.#camera);
    this.#spots();
  }

  #spots(): void {
    const { root, tags } = this.#groups[this.#act];
    root.updateWorldMatrix(true, false);
    this.handlers.onSpots(new Map(tags.map(({ anchor, owner, at }) => {
      const { x, y } = at.clone().add(owner.position).applyMatrix4(root.matrixWorld)
        .project(this.#camera);
      return [anchor, frameSpot(x, y, this.#camera.aspect)];
    })));
  }
}

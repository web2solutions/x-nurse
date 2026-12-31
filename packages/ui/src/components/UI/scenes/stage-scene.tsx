import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  chainPoints, curtainPoints, curtainRadius, dropHeight, frontOf, ganttOf, isBehind, muscles,
  pourPlaces, systemViews, turnTo, wallCell, wallColumns, wallPlaces, womanViews,
  type BodySystem, type Figure, type FigureKind, type Look, type Point, type SceneSpec, type Sex,
} from '../../../scene-layout';
import domainFigure, { glass, lathe, part, pillGeometry, solid } from './figures';
import heldBack from './picture-cost';
import PropFigure from './prop-figure';
import StageSet from './stage-set';
import softwareDrawing from './software-drawing';

const FOV = 34;
const HALF = Math.tan((FOV * Math.PI) / 360);
const NEAREST = 0.4;
const FARTHEST = 1.7;
/** The effects camera stays far enough for the head and the feet. */
const EFFECTS_NEAR = 1;
/** The body on the effects stage, larger now that the sentences sit beside it. */
const effectsScale = (looks: readonly Look[]): number => (looks.length ? 1.5 : 1.38);
/** The camera height, as an angle, before the visitor tilts it. */
const LEAN = {
  chain: 0.2, curtain: 0.2, domains: 0.3, wall: 0.1, pour: 0.22, body: 0.06, signals: 0.06,
  effects: 0.06, timeline: 0.12,
} as const;
/** How far, as an angle, a wall turns: its back has nothing to show. */
const WALL_TURN = 0.6;
/** The floor of the open jar. */
const JAR_FLOOR = -1.5;

type Beads = {
  mesh: THREE.InstancedMesh; home: Point[]; owner: number[]; size: number; colors: THREE.Color[];
  /** A chain only: where each bead is now, on its way home, and the links that follow. */
  moving?: { places: THREE.Vector3[]; sizes: number[]; links: THREE.InstancedMesh };
};
/** A capsule of the open jar: where it rests, and when it was let go. */
type Pill = { mesh: THREE.Mesh; home: THREE.Vector3; size: number; start: number };
type View = { look: THREE.Vector3; distance: number };
type Drag = { x: number; y: number; moved: boolean; id: number; speed: number; time: number };
type Handlers = {
  onPick: (index: number | null) => void;
  /** The item under the pointer, or the part of the body, with the pointer place in the stage. */
  onHover: (index: number | null, x: number, y: number, part?: string) => void;
  onOpen: (index: number) => void;
  onLost: () => void;
  /** Where each signal of a body is in the stage, on every frame (005/FR-037). */
  onPlaces?: (places: ([x: number, y: number] | null)[]) => void;
};

const approach = (from: number, to: number, rate: number) => from + (to - from) * Math.min(1, rate);

/**
 * Browser boundary of one public scene (005/FR-028, decision 0026). It draws a `SceneSpec`, moves
 * the camera, and reports picks. The wheel and a pinch zoom, a sideways wheel turns. The stage
 * never traps the scroll: a vertical touch stays with the page, and so does the wheel at both ends
 * of the zoom or while the page is already moving.
 */
export default class StageScene {
  readonly #renderer: THREE.WebGLRenderer;

  readonly #scene = new THREE.Scene();

  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);

  readonly #root = new THREE.Group();

  readonly #raycaster = new THREE.Raycaster();

  readonly #resize: ResizeObserver;

  readonly #visibility: IntersectionObserver;

  readonly #set: StageSet;

  readonly #environment: THREE.Texture;

  readonly #fingers = new Map<number, { x: number; y: number }>();

  #spec: SceneSpec;

  #beads: Beads | null = null;

  /** The objects of a turntable or a wall that can move; a plain figure has none. */
  #props: (PropFigure | null)[] = [];

  #columns = 1;

  #pills: Pill[] = [];

  /** The stations of an effects stage or of a timeline, and the labels they carry. */
  #stations: THREE.Group[] = [];


  #selected: number | null;

  #marked: readonly number[] | null = null;

  #hovered: number | null = null;

  #pointer: { x: number; y: number } | null = null;

  #probe = false;

  /** The name of the part of the body under the pointer. */
  #part: string | undefined;

  /** The system in focus, and whether the camera frames it instead of the chosen signal. */
  #system: BodySystem | null = null;

  #framed = false;

  /** What the body shows now: its system, and the place whose skin is open. */
  #angle = 0;

  #target: number | null = null;

  #speed = 0;

  #swing = 0;

  #tilt = 0;

  #tiltGoal = 0;

  #lift = 0;

  #sex: Sex = 'men';

  /** What the skin shows; empty for the anatomical model. */
  #looks: readonly Look[] = [];

  #close = false;

  #zoom = 1;

  #zoomGoal = 1;

  #look = new THREE.Vector3();

  #distance = 1;

  #drawn = false;

  #drag: Drag | null = null;

  #pinch = 0;

  #scrolled = -1000;

  /** Where the pointer last was, from the center: the zoom goes there. */
  readonly #aim = new THREE.Vector2();

  #touched = false;

  #visible = true;

  #frame = 0;

  #last = performance.now();

  /** Slow frames in a row, the seconds they took, and how many times the picture was made lighter. */
  #slow = 0;

  #late = 0;

  /** On the slowest machines, no picture before this moment: the page answers in between. */
  #next = 0;

  #painted = false;

  #lighter = 0;

  constructor(
    private readonly host: HTMLElement,
    spec: SceneSpec,
    selected: number | null,
    private readonly handlers: Handlers,
  ) {
    this.#spec = spec;
    this.#selected = selected;
    const weak = softwareDrawing();
    this.#renderer = new THREE.WebGLRenderer({ antialias: !weak, alpha: true });
    this.#renderer.setPixelRatio(weak ? 0.5 : Math.min(window.devicePixelRatio, 2));
    this.#renderer.shadowMap.enabled = !weak;
    if (weak) this.#lighter = 3;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;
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
    this.#scene.environmentIntensity = spec.kind === 'effects' ? 0.48 : 0.34;
    if (spec.kind === 'effects') {
      this.#renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.#renderer.toneMappingExposure = 1.02;
      this.#scene.add(new THREE.HemisphereLight('#fff6ee', '#3a2a24', 0.82));
    }
    this.#set = new StageSet(this.#scene);
    this.#scene.add(this.#root);
    canvas.addEventListener('pointerdown', this.#down);
    canvas.addEventListener('pointermove', this.#move);
    canvas.addEventListener('pointerup', this.#up);
    canvas.addEventListener('pointercancel', this.#cancel);
    canvas.addEventListener('pointerleave', this.#leave);
    canvas.addEventListener('dblclick', this.#double);
    canvas.addEventListener('wheel', this.#wheel, { passive: false });
    canvas.addEventListener('webglcontextlost', this.#lost);
    window.addEventListener('scroll', this.#scroll, { passive: true });
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(host);
    this.#visibility = new IntersectionObserver((entries) => {
      this.#visible = entries.at(-1)?.isIntersecting ?? true;
    });
    this.#visibility.observe(host);
    this.#build();
    this.#animate();
  }

  /** Replaces the drawing. A chain grows or shrinks from the one before it. */
  show(spec: SceneSpec): void {
    if (spec === this.#spec) return;
    if (this.#update(spec)) return;
    if (spec.kind !== 'chain' || this.#spec.kind !== 'chain') this.#angle = 0;
    this.#spec = spec;
    this.#target = null;
    this.#hovered = null;
    this.#build();
  }

  /** Moves the same objects to new values, so a slider never builds the scene again. */
  #update(spec: SceneSpec): boolean {
    const before = this.#spec;
    if (spec.kind !== 'domains' && spec.kind !== 'wall') return false;
    if (before.kind !== spec.kind || before.figures.length !== spec.figures.length) return false;
    const figures: Figure[] = spec.figures;
    const same = figures.every((figure, index) => {
      const prop = this.#props[index];
      if (prop && StageScene.#isProp(figure)) return prop.update(figure);
      const old: Figure | undefined = before.figures[index];
      return !prop && old?.kind === figure.kind && old.color === figure.color;
    });
    if (same) this.#spec = spec;
    return same;
  }

  static #isProp(figure: Figure): figure is Exclude<Figure, { kind: FigureKind }> {
    return [
      'ampoule', 'dial', 'jar', 'tower', 'plate', 'bar', 'body', 'signals', 'pack',
      'piece', 'seal', 'molecule',
    ].includes(figure.kind);
  }

  /** Brings an item to the front, with the camera close to it. Null steps back. */
  select(index: number | null): void {
    const changed = index !== this.#selected;
    this.#selected = index;
    this.#set.paint(this.host, this.#served);
    if (changed) this.#zoomGoal = 1;
    if (index !== null && this.#count > 0) this.#target = turnTo(this.#angle, index, this.#count);
    if (this.#spec.kind === 'body' && changed && index !== null) {
      // The body turns its back when the chosen group is there.
      const turned = isBehind(this.#spec.muscles[index]!) ? 1 : 0;
      this.#target = turnTo(this.#angle, turned, 2);
    }
    // The body turns its back when the chosen signal is there.
    if ((this.#spec.kind === 'signals' || this.#spec.kind === 'effects') && changed) {
      if (index !== null || !this.#touched) this.#target = turnTo(this.#angle, this.#behind ? 1 : 0, 2);
    }
    this.#tint();
  }

  #viewReady: Promise<unknown> = Promise.resolve();

  /** Settles when the first picture is whole; it fails when the files of a body do not arrive. */
  get ready(): Promise<unknown> {
    return Promise.all([...this.#props.map((prop) => prop?.ready), this.#viewReady]);
  }

  /** Leaves only these signals on the body; null leaves all of them. */
  mark(shown: readonly number[] | null): void {
    this.#marked = shown;
    this.#props[0]?.mark(shown);
  }

  /** Puts one system of the body in focus, and the camera around it (005/FR-036). */
  focus(system: BodySystem | null, framed: boolean, sex: Sex = 'men', looks: readonly Look[] = []): void {
    this.#framed = framed;
    if (framed) this.#zoomGoal = 1;
    if (system === this.#system && sex === this.#sex && looks.join() === this.#looks.join()) return;
    this.#system = system;
    this.#sex = sex;
    this.#looks = looks;
    if (this.#spec.kind === 'effects') {
      this.#props[0]?.object.scale.setScalar(effectsScale(looks));
    }
    if (this.#behind && !this.#touched) this.#target = turnTo(this.#angle, 1, 2);
    // A file that does not arrive leaves the system before it in the picture.
    const pending = this.#props[0]?.focus(system, sex, looks) ?? Promise.resolve();
    this.#viewReady = pending;
    pending.catch(() => {});
  }

  /** Brings the camera to a figure that stands alone, or back to the whole scene. */
  approach(close: boolean): void {
    if (close === this.#close) return;
    this.#close = close;
    this.#zoomGoal = 1;
  }

  /** Moves the camera closer (above 1) or away (below 1). */
  zoom(factor: number): void {
    const near = this.#spec.kind === 'effects' ? EFFECTS_NEAR : NEAREST;
    this.#zoomGoal = THREE.MathUtils.clamp(this.#zoomGoal / factor, near, FARTHEST);
  }

  /** Turns the scene by an angle, for the keyboard. */
  turn(radians: number): void {
    this.#touched = true;
    this.#speed = radians * 3;
  }

  /** Puts the camera back where the scene started. */
  reset(): void {
    this.#zoomGoal = 1;
    this.#tiltGoal = 0;
    this.#speed = 0;
    if (this.#spec.kind === 'chain') this.#target = 0;
    if (this.#spec.kind === 'effects' || this.#spec.kind === 'signals') {
      this.#target = 0;
      this.#touched = false;
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.#frame);
    window.removeEventListener('scroll', this.#scroll);
    this.#resize.disconnect();
    this.#visibility.disconnect();
    this.#clear();
    this.#set.dispose();
    this.#environment.dispose();
    this.#renderer.dispose();
    // Giving the context back loses it on purpose: that is no failure to report.
    this.#renderer.domElement.removeEventListener('webglcontextlost', this.#lost);
    this.#renderer.forceContextLoss();
    this.#renderer.domElement.remove();
  }

  /** Whether an object on the stage is a plate with its food. */
  get #served(): boolean {
    return 'figures' in this.#spec
      && this.#spec.figures.some((prop) => prop.kind === 'plate' && prop.food !== undefined);
  }

  /** Whether the chosen signal is on the back of the body. */
  get #behind(): boolean {
    if ((this.#spec.kind !== 'signals' && this.#spec.kind !== 'effects') || this.#selected === null) {
      return false;
    }
    return (this.#spec.places[this.#selected]?.[this.#sex]?.z ?? 0) < 0;
  }

  /** How far the camera tilts: a body seen from high above or from below loses its proportions. */
  get #tilts(): [low: number, high: number] {
    return ['body', 'signals', 'effects'].includes(this.#spec.kind) ? [-0.12, 0.3] : [-0.3, 0.75];
  }

  /** How many places the turntable has. A chain has none: its camera goes around it. */
  get #count(): number {
    if (this.#spec.kind === 'domains') return this.#spec.figures.length;
    return this.#spec.kind === 'curtain' ? this.#spec.strands.length : 0;
  }

  #lost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(this.#frame);
    this.handlers.onLost();
  };

  #spread(): number {
    const [first, second] = [...this.#fingers.values()];
    return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  }

  #down = (event: PointerEvent) => {
    this.#fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.#fingers.size > 1) {
      this.#pinch = this.#spread();
      this.#drag = null;
      return;
    }
    this.#drag = {
      x: event.clientX, y: event.clientY, moved: false, id: event.pointerId, speed: 0, time: event.timeStamp,
    };
    this.#speed = 0;
  };

  #move = (event: PointerEvent) => {
    const rect = this.#renderer.domElement.getBoundingClientRect();
    if (event.pointerType !== 'touch') {
      this.#pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.#probe = true;
    }
    if (this.#fingers.has(event.pointerId)) {
      this.#fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (this.#pinch) {
      const spread = this.#spread();
      if (spread) this.zoom(spread / this.#pinch);
      this.#pinch = spread;
      return;
    }
    const drag = this.#drag;
    if (!drag || drag.id !== event.pointerId) return;
    const across = event.clientX - drag.x;
    const along = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(across, along) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      this.#touched = true;
      this.#target = null;
      this.#renderer.domElement.setPointerCapture(event.pointerId);
    }
    // One full stage is half a turn, so the scene stays under the pointer on any screen.
    const radians = (across / Math.max(rect.width, 1)) * Math.PI * (this.#spec.kind === 'curtain' ? 0.6 : 1);
    this.#angle += radians;
    const seconds = Math.max((event.timeStamp - drag.time) / 1000, 0.004);
    drag.speed = approach(drag.speed, radians / seconds, 0.4);
    this.#tiltGoal = THREE.MathUtils.clamp(this.#tiltGoal + along * 0.003, ...this.#tilts);
    Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp });
  };

  #up = (event: PointerEvent) => {
    this.#fingers.delete(event.pointerId);
    if (this.#fingers.size < 2) this.#pinch = 0;
    const drag = this.#drag;
    this.#drag = null;
    if (!drag) return;
    if (!drag.moved) {
      const index = this.#hit(event.clientX, event.clientY);
      // A tap on a mark chooses that effect. A tap on the body that hits no mark leaves the view.
      if (this.#spec.kind === 'effects') {
        this.handlers.onPick(index);
        return;
      }
      if (index !== null || this.#spec.kind !== 'domains') this.handlers.onPick(index);
      return;
    }
    // A pointer that rested before it left throws nothing.
    const speed = event.timeStamp - drag.time > 90 ? 0 : THREE.MathUtils.clamp(drag.speed, -7, 7);
    // The effects body turns under the pointer. The stations stay, and the drag leaves the view.
    if (this.#spec.kind === 'effects') {
      this.#speed = 0;
      this.handlers.onPick(null);
      return;
    }
    if (this.#count === 0) {
      this.#speed = speed;
      return;
    }
    // The turntable coasts, and settles on the item that ends in front.
    const front = frontOf(this.#angle + speed * 0.3, this.#count);
    this.#target = this.#angle + speed * 0.3;
    this.#target = turnTo(this.#target, front, this.#count);
    this.handlers.onPick(front);
  };

  #cancel = (event: PointerEvent) => {
    this.#fingers.delete(event.pointerId);
    this.#pinch = 0;
    this.#drag = null;
  };

  #leave = () => {
    this.#pointer = null;
    this.#hover(null);
  };

  #double = (event: MouseEvent) => {
    const index = this.#hit(event.clientX, event.clientY);
    if (index !== null && this.#spec.kind !== 'chain') this.handlers.onOpen(index);
    else if (index === null) this.reset();
    else this.zoom(1.5);
  };

  #wheel = (event: WheelEvent) => {
    const line = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    const along = THREE.MathUtils.clamp(event.deltaY * line, -60, 60);
    const across = THREE.MathUtils.clamp(event.deltaX * line, -60, 60);
    const pinch = event.ctrlKey || event.metaKey;
    // A page already on the move keeps the wheel when the stage passes under the pointer.
    if (!pinch && event.timeStamp - this.#scrolled < 220) return;
    if (!pinch && Math.abs(across) > Math.abs(along)) {
      event.preventDefault();
      this.#touched = true;
      this.#target = null;
      this.#angle -= across * 0.004;
      return;
    }
    // Back at the opening view, or at the closest one, the wheel belongs to the page again.
    const widest = pinch ? FARTHEST : 1;
    const near = this.#spec.kind === 'effects' ? EFFECTS_NEAR : NEAREST;
    if (along > 0 ? this.#zoomGoal >= widest : this.#zoomGoal <= near) return;
    event.preventDefault();
    this.#zoomGoal = THREE.MathUtils.clamp(
      this.#zoomGoal * Math.exp(along * (pinch ? 0.008 : 0.0035)),
      near,
      widest,
    );
  };

  #scroll = (event: Event) => { this.#scrolled = event.timeStamp; };

  #hover(index: number | null): void {
    if (index !== this.#hovered) {
      this.#hovered = index;
      this.#renderer.domElement.style.cursor = index === null ? 'grab' : 'pointer';
    }
    this.handlers.onHover(index, this.#pointer?.x ?? 0, this.#pointer?.y ?? 0, index === null ? this.#part : undefined);
  }

  #hit(clientX: number, clientY: number): number | null {
    const rect = this.#renderer.domElement.getBoundingClientRect();
    this.#raycaster.setFromCamera(new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    ), this.#camera);
    const hits = this.#raycaster.intersectObject(this.#root, true).filter(({ object }) => StageScene.#seen(object));
    // The signals are drawn over the body, so they are also picked over it.
    const named = this.#spec.kind === 'signals' || this.#spec.kind === 'effects'
      || this.#spec.kind === 'timeline';
    const hit = named
      ? hits.find(({ object }) => typeof object.userData.index === 'number') ?? hits[0] : hits[0];
    // The effects body illustrates the chosen sentence. It does not name a muscle or an organ.
    this.#part = this.#spec.kind === 'effects'
      ? undefined
      : hit?.object.userData.label as string | undefined;
    if (!hit) return null;
    if (this.#beads && hit.object === this.#beads.mesh) {
      return this.#beads.owner[hit.instanceId ?? -1] ?? null;
    }
    let object: THREE.Object3D | null = hit.object;
    while (object) {
      if (typeof object.userData.index === 'number') return object.userData.index;
      if (this.#spec.kind === 'body' && typeof object.userData.muscle === 'number') {
        const at = this.#spec.muscles.indexOf(muscles[object.userData.muscle]!);
        return at < 0 ? null : at;
      }
      object = object.parent;
    }
    return null;
  }

  static #seen(object: THREE.Object3D): boolean {
    return object.visible && (object.parent === null || StageScene.#seen(object.parent));
  }

  #clear(): void {
    this.#props.forEach((prop) => prop?.dispose());
    this.#root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (Array.isArray(object.material) ? object.material : [object.material])
        .forEach((material: THREE.Material & { map?: THREE.Texture | null }) => {
          material.map?.dispose();
          material.dispose();
        });
    });
    this.#root.clear();
    this.#beads = null;
    this.#props = [];
    this.#pills = [];
    this.#stations = [];
  }

  #build(): void {
    const before = this.#beads?.moving;
    this.#clear();
    this.#root.rotation.set(0, 0, 0);
    this.#set.paint(this.host, this.#served);
    const spec = this.#spec;
    if (spec.kind === 'chain') this.#buildChain(spec.colors, before);
    else if (spec.kind === 'curtain') this.#buildCurtain(spec.strands);
    else if (spec.kind === 'pour') this.#buildPour(spec.pills);
    else if (spec.kind === 'wall') this.#buildWall(spec.figures);
    else if (spec.kind === 'body') this.#buildBody(spec.color);
    else if (spec.kind === 'signals') this.#buildSignals(spec);
    else if (spec.kind === 'effects') this.#buildEffects(spec);
    else if (spec.kind === 'timeline') this.#buildTimeline(spec);
    else this.#buildRing(spec.figures);
    this.#tint();
    this.#fit();
  }

  /** Puts one figure in its own seat, which answers to the pointer with its position. */
  #seat(figure: Figure, index: number, place: Point): void {
    const seat = new THREE.Group();
    seat.position.set(...place);
    seat.userData.index = index;
    const prop = StageScene.#isProp(figure) ? new PropFigure(figure) : null;
    this.#props[index] = prop;
    seat.add(prop ? prop.object : domainFigure((figure as { kind: FigureKind }).kind, figure.color));
    seat.traverse((object) => {
      if (object instanceof THREE.Mesh && !object.material.transparent) object.castShadow = true;
    });
    this.#root.add(seat);
  }

  #buildRing(figures: Figure[]): void {
    const reach = this.#reach;
    figures.forEach((figure, index) => {
      const angle = (index / figures.length) * Math.PI * 2;
      this.#seat(figure, index, [Math.sin(angle) * reach, 0, Math.cos(angle) * reach]);
    });
    this.#angle = turnTo(0, this.#selected ?? 0, figures.length);
  }

  #buildBody(color: string): void {
    const { also } = this.#spec as Extract<SceneSpec, { kind: 'body' }>;
    const body = new PropFigure({ kind: 'body', color, lit: null, also });
    this.#props = [body];
    this.#root.add(body.object);
    const chosen = this.#selected === null ? null : (this.#spec as Extract<SceneSpec, { kind: 'body' }>).muscles[this.#selected];
    this.#angle = chosen && isBehind(chosen) ? Math.PI : 0.35;
  }

  #buildSignals({ color, places }: Extract<SceneSpec, { kind: 'signals' }>): void {
    const body = new PropFigure({
      kind: 'signals', color, places, lit: this.#selected,
    });
    this.#props = [body];
    body.mark(this.#marked);
    if (this.#behind) this.#angle = Math.PI;
    this.#root.add(body.object);
    if (this.#system || this.#sex === 'women' || this.#looks.length) {
      body.ready.then(() => body.focus(this.#system, this.#sex, this.#looks)).catch(() => {});
    }
  }

  /** The camera of a body: all of it, the system in focus, or closer to the chosen signal. */
  #viewSignals({ places, alone }: Extract<SceneSpec, { kind: 'signals' }>, wide: number): View {
    const distance = Math.max(1.32 / HALF, 0.8 / wide);
    const place = this.#selected === null ? null : places[this.#selected]?.[this.#sex];
    // On an item page the whole body stands left of the zoom buttons.
    if (alone) return { look: new THREE.Vector3(Math.min(0.75, distance * wide * 0.4), -0.03, 0), distance };
    const view = this.#system && this.#framed ? (this.#sex === 'women' ? womanViews : systemViews)[this.#system] : undefined;
    if (view) {
      const half = view[1] * 0.72;
      return { look: new THREE.Vector3(0, view[0] * 0.72, 0), distance: Math.max(half / HALF, (half * 0.62) / wide) + 0.15 };
    }
    // The skin is seen from as near as its marks allow: one of them, or all of them together.
    const spots = place ? [place] : places.flatMap((own, index) => (
      own?.[this.#sex] && this.#marked?.includes(index) ? [own[this.#sex]!] : []));
    if (this.#looks.length && spots.length) {
      const heights = spots.map(({ y }) => y * 0.72);
      const [low, high] = [Math.min(...heights), Math.max(...heights)];
      // The head fills the picture; the trunk is wider, so it needs more room.
      const half = (high - low) / 2 + (low < 0.72 ? 0.52 : 0.24);
      return {
        look: new THREE.Vector3(0, (low + high) / 2, 0),
        distance: Math.min(distance, Math.max(half / HALF, half / wide) + 0.12),
      };
    }
    if (!place || this.#framed) return { look: new THREE.Vector3(0, this.#sex === 'women' ? -0.09 : -0.03, 0), distance };
    const { x, y, z } = place;
    if (this.#system === 'reproductive') return { look: new THREE.Vector3(x * 0.72, y * 0.72, 0), distance: distance * 0.3 };
    return { look: new THREE.Vector3(x * (z < 0 ? -0.36 : 0.36), THREE.MathUtils.clamp(y * 0.72, -0.5, 0.72), 0), distance: distance * 0.6 };
  }

  /** The body alone. The published sentences stay in HTML beside the stage. */
  #buildEffects({ color, places }: Extract<SceneSpec, { kind: 'effects' }>): void {
    const body = new PropFigure({
      kind: 'signals', color, places, lit: this.#selected, wide: true,
    });
    this.#props = [body];
    body.object.position.set(0, -0.04, 0);
    body.object.scale.setScalar(effectsScale(this.#looks));
    body.object.rotation.y = this.#angle;
    if (this.#behind) this.#angle = Math.PI;
    this.#root.add(body.object);
    if (this.#system || this.#sex === 'women' || this.#looks.length) {
      body.ready.then(() => body.focus(this.#system, this.#sex, this.#looks)).catch(() => {});
    }
  }

  /** The camera of the effects: the system in focus, or the whole body. */
  #viewEffects(_spec: Extract<SceneSpec, { kind: 'effects' }>, wide: number): View {
    const view = this.#system && this.#framed
      ? (this.#sex === 'women' ? womanViews : systemViews)[this.#system]
      : undefined;
    if (view) {
      const half = view[1] * 0.72;
      return {
        look: new THREE.Vector3(0, view[0] * 0.72, 0),
        distance: Math.max(half / HALF, (half * 0.62) / wide) + 0.15,
      };
    }
    // The person with skin is larger, and a wide stage no longer pushes the camera back.
    const tall = this.#looks.length ? 2.8 : 2.16;
    return {
      look: new THREE.Vector3(0, -0.02, 0),
      distance: Math.max(tall / HALF, 1.18 / wide),
    };
  }

  /** A Gantt: one row for each published span, on an axis of those numbers. */
  #buildTimeline({ color, stations }: Extract<SceneSpec, { kind: 'timeline' }>): void {
    const chart = ganttOf(stations);
    const width = 3.2;
    const left = -1.6;
    const row = Math.min(0.36, 1.9 / Math.max(stations.length, 1));
    const top = ((stations.length - 1) / 2) * row;
    const xOf = (value: number) => (
      left + ((value - chart.start) / (chart.end - chart.start)) * width
    );
    if (chart.unit) {
      this.#root.add(part(
        new THREE.BoxGeometry(width, 0.012, 0.012),
        solid(color),
        { at: [left + width / 2, -top - row * 0.85, 0] },
      ));
      // The axis numbers stay in HTML, beside the stage.
    }
    stations.forEach((_station, index) => {
      const y = top - index * row;
      const place = chart.rows[index] ?? { kind: 'untimed' as const };
      const seat = new THREE.Group();
      seat.userData.index = index;
      if (place.kind === 'span') {
        const from = xOf(place.from);
        const to = xOf(place.to);
        this.#root.add(part(
          new THREE.BoxGeometry(width, 0.016, 0.016),
          solid('#243044'),
          { at: [left + width / 2, y, 0] },
        ));
        if (!place.mark) {
          const bar = part(
            new THREE.BoxGeometry(Math.max(to - from, 0.1), Math.min(0.14, row * 0.42), 0.06),
            solid(color),
            { at: [(from + to) / 2, y, 0.03] },
          );
          bar.userData.index = index;
          this.#root.add(bar);
        }
        seat.position.set(place.mark ? from : (from + to) / 2, y, 0.08);
      } else {
        // An untimed mark sits in the label gutter, outside every numbered track.
        seat.position.set(left - 0.25, y, 0.08);
      }
      if (place.kind === 'untimed' || place.mark) {
        const bead = part(new THREE.SphereGeometry(0.055, 16, 12), solid(color));
        bead.userData.index = index;
        seat.add(bead);
      }
      this.#stations.push(seat);
      this.#root.add(seat);
    });
  }

  /** The camera of the timeline: the whole Gantt, or the chosen row. */
  #viewTimeline({ stations }: Extract<SceneSpec, { kind: 'timeline' }>, wide: number): View {
    const rows = Math.max(stations.length, 1);
    const row = Math.min(0.36, 1.9 / rows);
    const tall = ((rows - 1) / 2) * row + row * 0.85 + 0.28;
    // The chart is 3.2 wide. The camera fills the stage and keeps both ends and the axis in view.
    const halfWidth = stations.some((station) => !station.span) ? 1.98 : 1.68;
    const distance = Math.max((tall + 0.08) / HALF, halfWidth / wide);
    const rowSpan = Math.min(0.36, 1.9 / rows);
    if (this.#selected === null) {
      return { look: new THREE.Vector3(0, -rowSpan * 0.42, 0), distance };
    }
    const station = this.#stations[this.#selected];
    return {
      look: new THREE.Vector3(0, station?.position.y ?? 0, 0),
      distance,
    };
  }

  #buildWall(figures: Extract<SceneSpec, { kind: 'wall' }>['figures']): void {
    const kind = figures[0]?.kind ?? 'jar';
    this.#columns = wallColumns(figures.length, this.#aspect, kind);
    const { width, height } = wallCell(kind);
    const wood = solid('#16233f', { roughness: 0.6, clearcoat: 0.2 });
    const rows = Math.ceil(figures.length / this.#columns);
    const across = this.#columns * width + 0.3;
    // Peptide pieces and seals stand on their own. The shelf of jars would hide them.
    const pieces = figures.some((figure) => (
      figure.kind === 'piece' || figure.kind === 'seal' || figure.kind === 'molecule'
    ));
    if (!pieces) {
      this.#root.add(...Array.from({ length: rows }, (_, row) => part(
        new THREE.BoxGeometry(across, 0.12, 1.9),
        wood,
        { at: [0, ((rows - 1) / 2 - row) * height - 1.03, 0] },
      )));
    }
    this.#root.children.forEach((object) => {
      Object.assign(object, { castShadow: true, receiveShadow: true });
    });
    wallPlaces(figures.length, this.#columns, kind).forEach((place, index) => {
      this.#seat(figures[index]!, index, place);
    });
    this.#angle = 0;
  }

  #buildPour(pills: Extract<SceneSpec, { kind: 'pour' }>['pills']): void {
    const now = performance.now();
    const tall = Math.max(2.6, Math.ceil(pills.length / 9) * 0.44 + 0.9);
    this.#root.add(part(lathe([[0, 0.05], [1.4, 0.05], [1.5, 0.16], [1.5, tall - 0.35], [1.32, tall], [1.4, tall + 0.1]]), glass(), {
      at: [0, JAR_FLOOR, 0],
    }));
    this.#pills = pourPlaces(pills.length).map(([x, y, z], index) => {
      const { color, size } = pills[index]!;
      const mesh = new THREE.Mesh(pillGeometry(color), solid('#ffffff', { vertexColors: true }));
      mesh.userData.index = index;
      mesh.castShadow = true;
      mesh.rotation.set(Math.PI / 2 + Math.sin(index * 1.7) * 0.4, 0, index * 2.1);
      this.#root.add(mesh);
      return {
        mesh, home: new THREE.Vector3(x, JAR_FLOOR + 0.28 + y, z), size, start: now + index * 45,
      };
    });
  }

  #buildChain(colors: string[], before: Beads['moving']): void {
    const points = chainPoints(colors.length);
    this.#hang(points, colors, points.map((_, index) => index), 0.46);
    const links = this.#thread(points.slice(1).map((to, at) => [points[at]!, to]), 0.1);
    const tail = before?.places.at(-1);
    if (!this.#beads || !links) return;
    this.#beads.moving = {
      places: points.map((home, index) => (
        before?.places[index] ?? tail?.clone() ?? new THREE.Vector3(...home))),
      sizes: points.map((_, index) => before?.sizes[index] ?? (before ? 0 : 1)),
      links,
    };
  }

  #buildCurtain(strands: string[][]): void {
    const hung = curtainPoints(strands.map((strand) => strand.length));
    this.#hang(
      hung.flat(),
      hung.flatMap((points, at) => points.map((_, bead) => strands[at]?.[bead] ?? '#94a3b8')),
      hung.flatMap((points, at) => points.map(() => at)),
      0.21,
    );
    // The beads of a strand touch, so only the piece up to the hoop shows.
    this.#thread(hung.flatMap((points) => {
      const [top] = points;
      return top ? [[[top[0], 0, top[2]], top] as [Point, Point]] : [];
    }), 0.03);
    const metal = new THREE.MeshStandardMaterial({ color: '#c8d3e6', metalness: 0.9, roughness: 0.25 });
    const radius = curtainRadius(strands.length);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(Math.max(radius, 0.4), 0.11, 14, 160), metal);
    hoop.rotation.x = Math.PI / 2;
    this.#root.add(hoop);
    // Three cables hold the hoop, so it reads as a lamp and not as a wall.
    Array.from({ length: 3 }, (_, index) => (index / 3) * Math.PI * 2 + 0.4).forEach((angle) => {
      const foot = new THREE.Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
      const way = new THREE.Vector3(0, 14, 0).sub(foot);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, way.length(), 6), metal);
      cable.position.copy(foot).addScaledVector(way, 0.5);
      cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
      this.#root.add(cable);
    });
  }

  #hang(home: Point[], colors: string[], owner: number[], size: number): void {
    const many = home.length > 400;
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, many ? 16 : 28, many ? 12 : 20),
      new THREE.MeshPhysicalMaterial({
        roughness: 0.22, metalness: 0.04, clearcoat: 0.9, clearcoatRoughness: 0.15,
      }),
      Math.max(home.length, 1),
    );
    mesh.count = home.length;
    mesh.castShadow = true;
    mesh.receiveShadow = !many;
    this.#beads = {
      mesh, home, owner, size, colors: colors.map((value) => new THREE.Color(value)),
    };
    this.#root.add(mesh);
  }

  /** Dims what is not chosen, so the chosen strand stands out of the curtain. */
  #tint(): void {
    if (!this.#beads) return;
    const { mesh, colors, owner } = this.#beads;
    const dim = this.#spec.kind === 'curtain' && this.#selected !== null;
    const color = new THREE.Color();
    colors.forEach((own, index) => {
      color.copy(own);
      if (dim && owner[index] !== this.#selected) color.multiplyScalar(0.32);
      mesh.setColorAt(index, color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Moves a chain one step towards its shape, with its links. */
  #grow(step: number): void {
    const {
      mesh, home, size, moving,
    } = this.#beads!;
    const goal = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    home.forEach((own, index) => {
      const place = moving?.places[index] ?? new THREE.Vector3(...own);
      place.lerp(goal.set(...own), Math.min(1, step * 7));
      let scale = size;
      if (index === this.#selected) scale *= 1.45;
      else if (index === this.#hovered) scale *= 1.2;
      if (moving) {
        moving.sizes[index] = approach(moving.sizes[index] ?? 0, scale, step * 9);
        scale = moving.sizes[index]!;
      }
      mesh.setMatrixAt(index, matrix.makeScale(scale, scale, scale).setPosition(place));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (moving) {
      StageScene.#link(moving.links, moving.places.slice(1).map((to, at) => [moving.places[at]!, to]));
    }
  }

  /** Swings the strands: a fast turn throws them outwards, like a ride at a fair. */
  #swingBeads(seconds: number): void {
    const {
      mesh, home, owner, size,
    } = this.#beads!;
    const matrix = new THREE.Matrix4();
    const radius = Math.max(curtainRadius(this.#count), 0.001);
    const out = Math.min(Math.abs(this.#swing) * 0.16, 0.5);
    home.forEach(([x, y, z], index) => {
      const strand = owner[index]!;
      let scale = size;
      if (strand === this.#selected) scale *= 1.25;
      else if (strand === this.#hovered) scale *= 1.15;
      const sway = (Math.sin(seconds * 1.1 + strand * 0.7) * 0.01 + out) * -y;
      const lag = this.#swing * 0.05 * -y;
      matrix.makeScale(scale, scale, scale).setPosition(
        x + (x / radius) * sway - (z / radius) * lag,
        y,
        z + (z / radius) * sway + (x / radius) * lag,
      );
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  #thread(pairs: [Point, Point][], radius: number): THREE.InstancedMesh | null {
    if (!pairs.length) return null;
    const mesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(radius, radius, 1, 8),
      new THREE.MeshStandardMaterial({ color: '#8ea3c7', roughness: 0.45, metalness: 0.3 }),
      pairs.length,
    );
    StageScene.#link(mesh, pairs.map(([from, to]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)]));
    // The links take no picks, and a growing chain moves them out of their first box.
    mesh.raycast = () => {};
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    this.#root.add(mesh);
    return mesh;
  }

  /** Lays one rod between each pair of points. */
  static #link(mesh: THREE.InstancedMesh, links: [THREE.Vector3, THREE.Vector3][]): void {
    const up = new THREE.Vector3(0, 1, 0);
    const rod = new THREE.Object3D();
    links.forEach(([start, end], index) => {
      const way = end.clone().sub(start);
      rod.position.copy(start).addScaledVector(way, 0.5);
      rod.scale.set(1, Math.max(way.length(), 0.001), 1);
      rod.quaternion.setFromUnitVectors(up, way.normalize());
      rod.updateMatrix();
      mesh.setMatrixAt(index, rod.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  get #reach(): number { return Math.max(2.6, this.#count * 0.52); }

  get #depth(): number { return Math.max(3, ...(this.#beads?.home ?? []).map(([, y]) => -y)); }

  get #aspect(): number {
    return this.host.clientWidth / Math.max(this.host.clientHeight, 1) || 1;
  }

  #viewWall(figures: Extract<SceneSpec, { kind: 'wall' }>['figures'], wide: number): View {
    const kind = figures[0]?.kind ?? 'jar';
    const { width, height } = wallCell(kind);
    const rows = Math.ceil(figures.length / this.#columns);
    const whole = Math.max(
      ((this.#columns * width) / 2 + 0.5) / wide,
      ((rows * height) / 2 + 1.1 + rows * height * 0.06) / HALF,
    ) + 1;
    const place = this.#selected === null ? null
      : wallPlaces(figures.length, this.#columns, kind)[this.#selected];
    // One published structure fills the stage. A wall of them keeps every name in the picture.
    if (figures.length === 1 && figures[0]?.kind === 'molecule') {
      return {
        look: new THREE.Vector3(0, -0.2, 0),
        distance: Math.max(1.28 / HALF, 1.55 / wide) + 0.08,
      };
    }
    if (kind === 'piece' || kind === 'seal' || kind === 'molecule'
      || figures.some((figure) => figure.kind === 'piece' || figure.kind === 'molecule')) {
      const pad = figures.length === 1 ? 0.42 : 0.18;
      const distance = Math.max(
        ((this.#columns * width) / 2 + pad) / wide,
        ((rows * height) / 2 + pad) / HALF,
      ) + 0.12;
      return { look: new THREE.Vector3(0, figures.length === 1 ? -0.18 : -0.06, 0), distance };
    }
    if (!place) return { look: new THREE.Vector3(0, rows * height * 0.06, 0), distance: whole };
    const distance = Math.min(
      whole,
      Math.max(whole * 0.62, Math.max(height, 2.2) / Math.min(HALF, wide)),
    );
    // The camera slides only as far as the part of the wall that is out of the picture.
    const slide = (to: number, half: number, seen: number) => {
      const most = Math.max(0, half + 0.5 - seen);
      return THREE.MathUtils.clamp(to, -most, most);
    };
    return {
      look: new THREE.Vector3(
        slide(place[0], (this.#columns * width) / 2, wide * (distance - 1)),
        slide(place[1], (rows * height) / 2, HALF * (distance - 1)),
        0.4,
      ),
      distance,
    };
  }

  /** Where the camera looks and from how far: the whole scene, or the chosen item. */
  #view(): View {
    const wide = HALF * this.#camera.aspect;
    if (this.#spec.kind === 'wall') return this.#viewWall(this.#spec.figures, wide);
    if (this.#spec.kind === 'body') {
      return { look: new THREE.Vector3(0, -0.03, 0), distance: Math.max(1.32 / HALF, 0.8 / wide) };
    }
    if (this.#spec.kind === 'signals') return this.#viewSignals(this.#spec, wide);
    if (this.#spec.kind === 'effects') return this.#viewEffects(this.#spec, wide);
    if (this.#spec.kind === 'timeline') return this.#viewTimeline(this.#spec, wide);
    if (this.#spec.kind === 'pour') {
      return {
        look: new THREE.Vector3(0, 0.1, 0), distance: Math.max(2.1 / HALF, 1.8 / wide) + 1.5,
      };
    }
    if (this.#spec.kind === 'domains' && this.#count === 1) {
      // A pack is narrow and has no plate under it, so the camera stands nearer.
      if (this.#spec.figures[0]?.kind === 'pack') {
        return {
          look: new THREE.Vector3(0, this.#close ? 0.06 : -0.02, this.#reach),
          distance: Math.max((this.#close ? 1.6 : 1.64) / HALF, 1.85 / wide) + 0.7,
        };
      }
      // A seal or a ring fills the picture, so the published fact stays readable.
      if (this.#spec.figures[0]?.kind === 'seal' || this.#spec.figures[0]?.kind === 'dial') {
        return {
          look: new THREE.Vector3(0, -0.04, this.#reach),
          distance: Math.max(1.35 / HALF, 1.55 / wide) + 0.28,
        };
      }
      // Close to it, the picture has the object and no floor around it.
      if (this.#close) {
        return {
          look: new THREE.Vector3(0, -0.45, this.#reach),
          distance: Math.max(1.48 / HALF, 1.95 / wide) + 0.9,
        };
      }
      // One figure alone fills the picture, with floor below it.
      return {
        look: new THREE.Vector3(0, -0.2, this.#reach),
        distance: Math.max(1.95 / HALF, 2.3 / wide) + 0.6,
      };
    }
    if (this.#spec.kind === 'domains') {
      return {
        look: new THREE.Vector3(0, 0.15, this.#reach * 0.55),
        distance: Math.max(1.9 / HALF, (this.#spec.figures[0]?.kind === 'bar' ? 2.7 : 2.1) / wide)
          + this.#reach * 0.45,
      };
    }
    if (this.#spec.kind === 'curtain') {
      const radius = curtainRadius(this.#count);
      if (this.#selected !== null) {
        const beads = this.#beads!.home.filter((_, at) => this.#beads!.owner[at] === this.#selected);
        const length = Math.max(2, ...beads.map(([, y]) => -y));
        return {
          look: new THREE.Vector3(0, -length / 2, radius),
          distance: Math.max((length / 2 + 0.9) / HALF, 7),
        };
      }
      const depth = this.#depth;
      return {
        look: new THREE.Vector3(0, -depth / 2, 0),
        distance: Math.max((depth / 2 + 2.4) / HALF, (radius + 1) / wide) + radius * 0.95,
      };
    }
    const home = this.#beads?.home ?? [];
    const reach = Math.max(2, ...home.map((point) => Math.hypot(...point))) + 0.7;
    const tall = Math.max(1.8, ...home.map(([, y, z]) => Math.hypot(y, z))) + 0.7;
    const distance = Math.max(reach / wide, tall / HALF) + reach * 0.35;
    const place = this.#selected === null ? null : this.#beads?.moving?.places[this.#selected];
    if (!place) return { look: new THREE.Vector3(), distance };
    return {
      look: this.#root.localToWorld(place.clone()).multiplyScalar(0.85),
      distance: Math.max(distance * 0.45, 5),
    };
  }

  /** Sizes the canvas and the set around the drawing. */
  #fit(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.#renderer.setSize(width, height);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    if (this.#spec.kind === 'wall' && this.#spec.figures[0]) {
      const { figures } = this.#spec;
      // A turned phone gets its own number of columns.
      if (wallColumns(figures.length, this.#aspect, figures[0]!.kind) !== this.#columns) {
        this.#build();
        return;
      }
    }
    const chosen = this.#selected;
    this.#selected = null;
    const whole = this.#view();
    this.#selected = chosen;
    const home = this.#beads?.home ?? [];
    this.#set.floor(this.#spec.kind !== 'timeline');
    if (this.#spec.kind === 'curtain') {
      this.#set.arrange(-this.#depth - 1.1, curtainRadius(this.#count) + 3, whole.distance);
    } else if (this.#spec.kind === 'chain') {
      const low = Math.max(1.5, ...home.map(([, y, z]) => Math.hypot(y, z)));
      this.#set.arrange(-low - 1, Math.max(4, ...home.map((point) => Math.hypot(...point))), whole.distance);
    } else if (this.#spec.kind === 'wall') {
      const { figures } = this.#spec;
      const { width: across, height: tall } = wallCell(figures[0]?.kind ?? 'jar');
      const rows = Math.ceil(figures.length / this.#columns);
      this.#set.arrange(-(rows * tall) / 2 - 0.2, Math.max(4, this.#columns * across * 0.7), whole.distance);
    } else if (['body', 'signals', 'effects'].includes(this.#spec.kind)) {
      this.#set.arrange(-1.13, 2, whole.distance);
    } else if (this.#spec.kind === 'timeline') {
      this.#set.arrange(-1.6, 2.4, whole.distance);
    }
    else if (this.#spec.kind === 'pour') this.#set.arrange(JAR_FLOOR - 0.04, 4, whole.distance);
    else this.#set.arrange(-1.45, this.#reach + 2, whole.distance);
    if (this.#drawn) return;
    // The first drawing opens with a short move of the camera towards it.
    this.#look.copy(whole.look);
    this.#distance = whole.distance * 1.35;
    this.#drawn = true;
  }

  /**
   * Keeps the page answering on a slow machine: after a second of slow frames the scene drops its
   * shadows, then draws at half the resolution, and then leaves the page two
   * thirds of the time.
   */
  #lighten(took: number): void {
    const slow = took > 0.05;
    this.#slow = slow ? this.#slow + 1 : 0;
    this.#late = slow ? this.#late + took : 0;
    // A few long frames alone are the files of a body on their way to the screen.
    if (this.#slow < 4 || this.#late < 0.75 || this.#lighter === 3) return;
    if (heldBack(this.#renderer, this.#scene, this.#camera)) {
      this.#slow = 0;
      this.#late = 0;
      return;
    }
    // A machine this slow would spend seconds on each step, so it takes two at once.
    this.#lighter = Math.min(3, this.#lighter + (this.#late / this.#slow > 0.2 ? 2 : 1));
    this.#slow = 0;
    this.#late = 0;
    this.#scene.traverse((object) => {
      if (object instanceof THREE.Light) Object.assign(object, { castShadow: false });
    });
    if (this.#lighter > 1) this.#renderer.setPixelRatio(0.5);
  }

  #animate = () => {
    this.#frame = requestAnimationFrame(this.#animate);
    const now = performance.now();
    if (this.#lighter === 3 && this.#painted) {
      this.#painted = false;
      this.#next = now + Math.min((now - this.#last) * 2, 1000);
    }
    if (now < this.#next) return;
    const took = (now - this.#last) / 1000;
    this.#last = now;
    if (!this.#visible || document.hidden) {
      this.#slow = 0;
      this.#late = 0;
      return;
    }
    if (this.#lighter < 3) this.#lighten(took);
    // Far-apart pictures move further each time, so the camera still arrives.
    const step = Math.min(took, this.#lighter === 3 ? 0.4 : 0.1);
    const { kind } = this.#spec;
    const previous = this.#angle;
    if (this.#target !== null) {
      this.#angle = approach(this.#angle, this.#target, step * 4.5);
      if (Math.abs(this.#target - this.#angle) < 0.0005) this.#target = null;
    } else if (!this.#drag) {
      this.#angle += this.#speed * step;
      this.#speed *= Math.exp(-step * 2.4);
      if (kind === 'signals' && !this.#touched && this.#selected === null) {
        // At rest the body looks from side to side, so its signals are seen in depth.
        this.#angle = approach(this.#angle, Math.sin(now / 2800) * 0.35, step * 1.5);
      }
      if (kind === 'curtain' && !this.#touched && this.#selected === null) this.#angle += 0.1 * step;
    }
    if (kind === 'wall') this.#angle = THREE.MathUtils.clamp(this.#angle, -WALL_TURN, WALL_TURN);
    this.#swing = approach(this.#swing, (this.#angle - previous) / Math.max(step, 0.001), step * 5);
    if (kind === 'effects') {
      this.#root.rotation.y = 0;
      const body = this.#props[0]?.object;
      if (body) body.rotation.y = this.#angle;
    } else if (kind !== 'chain' && kind !== 'timeline') this.#root.rotation.y = this.#angle;
    else if (kind === 'chain' && this.#selected === null && !this.#drag) {
      this.#root.rotation.x += 0.22 * step;
    }
    if (this.#spec.kind === 'domains') this.#poseFigures(now, step);
    this.#props.forEach((prop) => prop?.step(step * 7));
    if (this.#spec.kind === 'body') {
      this.#props[0]?.light(this.#spec.muscles[this.#hovered ?? this.#selected ?? -1] ?? null);
    }
    if (kind === 'signals' || kind === 'effects') {
      const whole = Math.max(1.32 / HALF, 0.8 / (HALF * this.#camera.aspect));
      this.#props[0]?.near(Math.min(1, this.#camera.position.distanceTo(this.#look) / whole));
      this.#props[0]?.signal(this.#hovered ?? this.#selected);
    }
    if (kind === 'effects' || kind === 'timeline') {
      this.#stations.forEach((station, index) => {
        const chosen = index === (this.#hovered ?? this.#selected);
        station.position.z = approach(station.position.z, chosen ? 0.28 : 0.08, step * 6);
        station.scale.setScalar(approach(station.scale.x, chosen ? 1.06 : 1, step * 6));
      });
    }
    if (kind === 'pour') this.#fall(now, step);
    if (kind === 'chain') this.#grow(step);
    else if (this.#beads) this.#swingBeads(now / 1000);
    this.#film(step);
    this.#set.drift(now / 1000, step);
    if (this.#probe && this.#pointer && !this.#drag) {
      const rect = this.#renderer.domElement.getBoundingClientRect();
      this.#hover(this.#hit(this.#pointer.x + rect.left, this.#pointer.y + rect.top));
    } else if (this.#drag?.moved) this.#hover(null);
    this.#probe = false;
    this.#renderer.render(this.#scene, this.#camera);
    this.#painted = true;
    if (this.#spec.kind === 'signals') this.#tellPlaces(this.#spec);
  };

  #tellPlaces({ places }: Extract<SceneSpec, { kind: 'signals' }>): void {
    if (!this.handlers.onPlaces) return;
    const { clientWidth: width, clientHeight: height } = this.host;
    this.handlers.onPlaces(places.map((place) => {
      const own = place?.[this.#sex];
      if (!own) return null;
      const spot = this.#root.localToWorld(new THREE.Vector3(own.x, own.y, own.z)
        .multiplyScalar(0.72)).project(this.#camera);
      return [((spot.x + 1) / 2) * width, ((1 - spot.y) / 2) * height];
    }));
  }

  /** Drops the capsules one after another, and lifts the chosen one out of the jar. */
  #fall(now: number, step: number): void {
    const facing = new THREE.Vector3(0, 1.75, 0.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.#angle);
    this.#pills.forEach(({
      mesh, home, size, start,
    }, index) => {
      const chosen = index === this.#selected;
      const height = dropHeight((now - start) / 1100) * 4.2;
      mesh.visible = now >= start;
      if (height > 0) mesh.position.set(home.x, home.y + height, home.z);
      else mesh.position.lerp(chosen ? facing : home, Math.min(1, step * 6));
      let scale = size;
      if (chosen) scale = 2;
      else if (index === this.#hovered) scale *= 1.25;
      mesh.scale.setScalar(approach(mesh.scale.x, scale, step * 7));
      if (chosen) mesh.rotation.z += step * 0.9;
    });
  }

  /** Every figure faces the visitor; the one in front turns slowly and grows. */
  #poseFigures(now: number, step: number): void {
    const front = frontOf(this.#angle, this.#count);
    // A label has to stay readable, so a pack turns less than a plate.
    const { figures = [] } = this.#spec as { figures?: readonly Figure[] };
    const sway = figures[front]?.kind === 'pack' ? 0.18 : 0.5;
    this.#root.children.forEach((seat, index) => {
      let size = index === front ? 1.3 : 0.8;
      if (index === this.#hovered && index !== front) size = 0.95;
      seat.scale.setScalar(approach(seat.scale.x, size, step * 6));
      const lift = index === front ? 0.12 + Math.sin(now / 900) * 0.06 : -0.25;
      seat.position.setY(approach(seat.position.y, lift, step * 5));
      seat.rotation.set(0, -this.#angle + (index === front ? Math.sin(now / 1400) * sway : 0), 0);
    });
  }

  /** Moves the camera: to the view of the moment, with the zoom, the tilt and the pointer. */
  #film(step: number): void {
    const view = this.#view();
    this.#look.lerp(view.look, Math.min(1, step * 4));
    this.#distance = approach(this.#distance, view.distance, step * 3.5);
    this.#zoom = approach(this.#zoom, this.#zoomGoal, step * 8);
    // The scene leans a little towards the pointer, which is what gives it depth at rest.
    const across = this.#pointer ? this.#pointer.x / Math.max(this.host.clientWidth, 1) - 0.5 : 0;
    const along = this.#pointer ? this.#pointer.y / Math.max(this.host.clientHeight, 1) - 0.5 : 0;
    this.#tilt = approach(this.#tilt, this.#tiltGoal + along * 0.12, step * 5);
    this.#side = approach(this.#side, across * 0.22, step * 5);
    if (this.#pointer) this.#aim.set(across, -along);
    const yaw = this.#side - (this.#spec.kind === 'chain' ? this.#angle : 0);
    // The crown is seen from above, and so is an object up close.
    this.#lift = approach(this.#lift, this.#looks.includes('crown') ? 0.55 / this.#looks.length : Number(this.#close) * 0.14, step * 4);
    const pitch = LEAN[this.#spec.kind] + this.#tilt + this.#lift;
    const away = this.#distance * this.#zoom;
    this.#camera.position.set(
      this.#look.x + Math.sin(yaw) * Math.cos(pitch) * away,
      this.#look.y + Math.sin(pitch) * away,
      this.#look.z + Math.cos(yaw) * Math.cos(pitch) * away,
    );
    this.#camera.lookAt(this.#look);
    // Closer than the opening view, the camera also slides towards the pointer.
    const closer = Math.max(0, 1 - this.#zoom) * this.#distance * HALF * 1.6;
    this.#slide.lerp(this.#aim, Math.min(1, step * 5));
    this.#camera.translateX(this.#slide.x * closer * this.#camera.aspect);
    this.#camera.translateY(this.#slide.y * closer);
  }

  readonly #slide = new THREE.Vector2();

  #side = 0;
}

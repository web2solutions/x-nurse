import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { PlateItem } from '../../../plate-layout';
import { lathe, part, solid } from './figures';
import foodPiece from './food-pieces';
import heldBack from './picture-cost';
import softwareDrawing from './software-drawing';

const UNIT = 1 / 50;
/** The flat drawing leaves more plate around the food than a photograph would. */
const SERVED = 1.2;
const FOV = 30;
const REACH = 2.35;
const FALL = 1.3;

type Handlers = {
  /** A food was chosen, or null when the empty plate was. */
  onPick: (index: number | null) => void;
  onHover: (index: number | null, x: number, y: number) => void;
  onLost: () => void;
};

type Food = {
  item: PlateItem; group: THREE.Group; height: number; speed: number; wait: number; lift: number;
};

type Drag = { x: number; y: number; turn: number; tilt: number; far: boolean };

/**
 * A dish in 3D (029/FR-004, decision 0050): the plate turns with the finger, each food falls into
 * its place, and the chosen one rises. It draws only while it moves and is on the screen.
 * Without a graphics card, or after slow frames, it is still, lighter, and drawn only on a change.
 */
export default class PlateScene {
  readonly #renderer: THREE.WebGLRenderer;

  readonly #scene = new THREE.Scene();

  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);

  readonly #table = new THREE.Group();

  readonly #dish = new THREE.Group();

  readonly #environment: THREE.Texture;

  readonly #resize: ResizeObserver;

  readonly #visibility: IntersectionObserver;

  readonly #ray = new THREE.Raycaster();

  #foods: Food[] = [];

  #selected: number | null = null;

  #hovered: number | null = null;

  #drag: Drag | null = null;

  #turn = -0.35;

  #tilt = 0.96;

  #spin = 0;

  /** Seconds the plate still turns alone. A touch ends it, and then nothing is drawn. */
  #alone = 8;

  #distance = 9;

  #visible = true;

  #frame = 0;

  #last = 0;

  /** Slow frames in a row. */
  #slow = 0;

  /** True when the machine cannot afford shadows, full resolution, or movement on its own. */
  #light = false;

  constructor(
    private readonly host: HTMLElement,
    items: readonly PlateItem[],
    private readonly handlers: Handlers,
  ) {
    const weak = softwareDrawing();
    this.#renderer = new THREE.WebGLRenderer({ antialias: !weak, alpha: true });
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.#renderer.shadowMap.enabled = !weak;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#renderer.toneMapping = THREE.NeutralToneMapping;
    this.#renderer.toneMappingExposure = 0.95;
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
    this.#scene.environmentIntensity = 0.38;
    this.#lamps();
    this.#scene.add(this.#table);
    this.#dish.scale.setScalar(SERVED);
    this.#table.add(PlateScene.#plate(), this.#dish);
    canvas.addEventListener('pointerdown', this.#down);
    canvas.addEventListener('pointermove', this.#move);
    canvas.addEventListener('pointerup', this.#up);
    canvas.addEventListener('pointercancel', this.#leave);
    canvas.addEventListener('pointerleave', this.#leave);
    canvas.addEventListener('webglcontextlost', this.#lost);
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(host);
    this.#visibility = new IntersectionObserver((entries) => {
      this.#visible = entries.at(-1)?.isIntersecting ?? true;
      this.#wake();
    });
    this.#visibility.observe(host);
    if (weak) {
      this.#lighten();
    }
    this.show(items);
    this.#fit();
  }

  /** Foods already on the plate stay there, new ones fall in, and the others leave. */
  show(items: readonly PlateItem[]): void {
    const before = new Map(this.#foods.map((food) => [food.item.key, food]));
    let falling = 0;
    this.#foods = items.map((item) => {
      const known = before.get(item.key);
      if (known !== undefined && known.item.shape === item.shape
        && Math.abs(known.item.size - item.size) < 0.001) {
        before.delete(item.key);
        known.item = item;
        known.group.position.set(item.x * UNIT, known.group.position.y, item.y * UNIT);
        return known;
      }
      const group = foodPiece(item.shape, item.size);
      const falls = known === undefined && !this.#light;
      group.position.set(item.x * UNIT, falls ? FALL : 0, item.y * UNIT);
      this.#dish.add(group);
      falling += 1;
      return {
        item,
        group,
        // A food that only changed its size grows where it is.
        height: falls ? FALL : 0,
        speed: 0,
        wait: falls ? falling * 0.09 : 0,
        lift: 0,
      };
    });
    before.forEach(({ group }) => {
      this.#dish.remove(group);
      PlateScene.#free(group);
    });
    this.#hovered = null;
    this.#wake();
  }

  select(index: number | null): void {
    this.#selected = index;
    this.#wake();
  }

  turn(by: number): void {
    this.#alone = 0;
    this.#turn += by;
    this.#wake();
  }

  dispose(): void {
    cancelAnimationFrame(this.#frame);
    this.#resize.disconnect();
    this.#visibility.disconnect();
    PlateScene.#free(this.#scene);
    this.#environment.dispose();
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
  }

  #lamps(): void {
    const sun = new THREE.DirectionalLight('#fff0d8', 1.9);
    sun.position.set(-4.2, 5.2, 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    const { camera } = sun.shadow;
    [camera.left, camera.right, camera.top, camera.bottom] = [-4, 4, 4, -4];
    const back = new THREE.DirectionalLight('#8fb4ff', 0.7);
    back.position.set(4, 3, -4);
    const floor = part(new THREE.CircleGeometry(5, 48), new THREE.ShadowMaterial({ opacity: 0.42 }), {
      at: [0, -0.24, 0], turn: [-Math.PI / 2, 0, 0],
    });
    floor.receiveShadow = true;
    this.#scene.add(sun, back, floor);
  }

  static #plate(): THREE.Object3D {
    const plate = part(lathe([
      [0, -0.2], [1.1, -0.2], [1.2, -0.17], [1.75, -0.03], [2.04, 0.1], [2.09, 0.14], [2.07, 0.17],
      [1.98, 0.155], [1.72, 0.06], [1.6, 0.015], [1.48, 0], [0, 0],
    ], 96), solid('#ece6d8', {
      roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide,
    }));
    plate.castShadow = true;
    plate.receiveShadow = true;
    // A glazed line on the rim, so the edge reads on a light page too.
    const line = part(new THREE.TorusGeometry(1.98, 0.022, 10, 128), solid('#3f6fd8', {
      roughness: 0.3, clearcoat: 1,
    }), { at: [0, 0.15, 0], turn: [Math.PI / 2, 0, 0] });
    line.scale.z = 0.4;
    return new THREE.Group().add(plate, line);
  }

  static #free(root: THREE.Object3D): void {
    root.traverse((one) => {
      const mesh = one as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }
      mesh.geometry.dispose();
      [mesh.material].flat().forEach((material) => {
        (material as THREE.MeshPhysicalMaterial).map?.dispose();
        material.dispose();
      });
    });
  }

  #fit(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) {
      return;
    }
    this.#renderer.setSize(width, height);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    const half = Math.tan((FOV * Math.PI) / 360) * Math.min(1, this.#camera.aspect);
    this.#distance = REACH / half;
    this.#wake();
  }

  #wake(): void {
    if (this.#frame === 0 && this.#visible) {
      this.#last = performance.now();
      this.#frame = requestAnimationFrame(this.#draw);
    }
  }

  /** Keeps the page answering: no shadows, half the resolution, and every food in its place. */
  #lighten(): void {
    this.#light = true;
    this.#alone = 0;
    this.#spin = 0;
    this.#scene.traverse((one) => {
      if (one instanceof THREE.Light) {
        Object.assign(one, { castShadow: false });
      }
    });
    this.#renderer.setPixelRatio(0.5);
    this.#foods.forEach((food) => Object.assign(food, { height: 0, speed: 0, wait: 0 }));
  }

  readonly #draw = (now: number): void => {
    // A few long frames alone are the first pictures; six in a row are the machine.
    this.#slow = now - this.#last > 60 ? this.#slow + 1 : 0;
    if (!this.#light && this.#slow >= 6) {
      this.#slow = 0;
      if (!heldBack(this.#renderer, this.#scene, this.#camera)) this.#lighten();
    }
    const time = Math.min(0.05, Math.max(0, (now - this.#last) / 1000));
    this.#last = now;
    this.#frame = 0;
    const moving = this.#step(time);
    this.#table.rotation.y = this.#turn;
    this.#camera.position.set(
      0,
      Math.sin(this.#tilt) * this.#distance,
      Math.cos(this.#tilt) * this.#distance,
    );
    this.#camera.lookAt(0, 0, 0);
    this.#renderer.render(this.#scene, this.#camera);
    if (moving && this.#visible) {
      this.#frame = requestAnimationFrame(this.#draw);
    }
  };

  /** True while something still moves. */
  #step(time: number): boolean {
    if (this.#alone > 0) {
      this.#alone -= time;
      this.#turn += time * 0.14 * Math.min(1, Math.max(0, this.#alone));
    }
    if (this.#drag === null) {
      this.#turn += this.#spin * time;
      this.#spin *= this.#light ? 0 : Math.exp(-time * 3.5);
    }
    let settled = Math.abs(this.#spin) < 0.01;
    this.#foods.forEach((food, index) => {
      const fall = food;
      if (fall.wait > 0) {
        fall.wait -= time;
        settled = false;
      } else if (fall.height > 0 || fall.speed > 0) {
        fall.speed -= 15 * time;
        fall.height += fall.speed * time;
        if (fall.height <= 0) {
          fall.height = 0;
          fall.speed = fall.speed < -1.4 ? -fall.speed * 0.28 : 0;
        }
        settled = false;
      }
      const goal = index === this.#selected ? 0.55 : Number(index === this.#hovered) * 0.14;
      fall.lift += (goal - fall.lift) * (this.#light ? 1 : Math.min(1, time * 9));
      settled = settled && Math.abs(goal - fall.lift) < 0.004;
      fall.group.position.y = fall.height + fall.lift;
      fall.group.visible = fall.wait <= 0;
    });
    return this.#alone > 0 || !settled;
  }

  #hit(event: PointerEvent): number | null {
    const box = this.#renderer.domElement.getBoundingClientRect();
    this.#ray.setFromCamera(new THREE.Vector2(
      ((event.clientX - box.left) / Math.max(1, box.width)) * 2 - 1,
      1 - ((event.clientY - box.top) / Math.max(1, box.height)) * 2,
    ), this.#camera);
    const [first] = this.#foods
      .flatMap(({ group }, index) => this.#ray.intersectObject(group, true)
        .map(({ distance }) => ({ distance, index })))
      .sort((left, right) => left.distance - right.distance);
    return first?.index ?? null;
  }

  readonly #down = (event: PointerEvent): void => {
    this.#alone = 0;
    this.#spin = 0;
    this.#drag = {
      x: event.clientX, y: event.clientY, turn: this.#turn, tilt: this.#tilt, far: false,
    };
    this.#renderer.domElement.style.cursor = 'grabbing';
  };

  readonly #move = (event: PointerEvent): void => {
    const drag = this.#drag;
    if (drag === null) {
      const box = this.#renderer.domElement.getBoundingClientRect();
      this.#hovered = event.pointerType === 'touch' ? null : this.#hit(event);
      this.#renderer.domElement.style.cursor = this.#hovered === null ? 'grab' : 'pointer';
      this.handlers.onHover(this.#hovered, event.clientX - box.left, event.clientY - box.top);
      this.#wake();
      return;
    }
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    drag.far = drag.far || Math.hypot(dx, dy) > 5;
    const next = drag.turn + dx * 0.011;
    this.#spin = (next - this.#turn) * 30;
    this.#turn = next;
    this.#tilt = Math.min(1.45, Math.max(0.42, drag.tilt + dy * 0.006));
    this.#wake();
  };

  readonly #up = (event: PointerEvent): void => {
    const far = this.#drag?.far ?? true;
    this.#drag = null;
    this.#renderer.domElement.style.cursor = 'grab';
    if (!far) {
      this.#spin = 0;
      this.handlers.onPick(this.#hit(event));
    }
    this.#wake();
  };

  readonly #leave = (): void => {
    this.#drag = null;
    this.#hovered = null;
    this.handlers.onHover(null, 0, 0);
    this.#wake();
  };

  readonly #lost = (event: Event): void => {
    event.preventDefault();
    this.handlers.onLost();
  };
}

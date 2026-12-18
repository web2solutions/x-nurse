import * as THREE from 'three';
import {
  bodyShapes, macroColors, muscleShapes, muscles, PLATE_LIMIT, platePlace, type BodyShape, type Muscle, type Prop,
} from '../../../scene-layout';
import {
  capsule, glass, lathe, metal, part, solid,
} from './figures';

type Kind<K extends Prop['kind']> = Extract<Prop, { kind: K }>;

const BODY = 1.26;
const FLOOR = -0.94;
const DARK = '#22335a';

const bodyPart = ({ at, size, lean }: BodyShape, material: THREE.Material) => {
  const mesh = part(new THREE.SphereGeometry(1, 36, 24), material, { at: [...at], turn: [0, 0, lean] });
  mesh.scale.set(...size);
  return mesh;
};

/** One object that shows a published item. A new value moves it; it is never built again. */
export default class PropFigure {
  readonly object = new THREE.Group();

  #prop: Prop;

  /** Runs on every frame: carries the drawing to the values of the moment. */
  #follow: (rate: number) => void = () => {};

  #open = 0;

  #opened = false;

  constructor(prop: Prop) {
    this.#prop = prop;
    if (prop.kind === 'ampoule') this.#ampoule(prop);
    else if (prop.kind === 'dial') this.#dial(prop);
    else if (prop.kind === 'jar') this.#jar(prop);
    else if (prop.kind === 'tower') this.#tower(prop);
    else if (prop.kind === 'plate') this.#plate(prop);
    else if (prop.kind === 'bar') this.#bar(prop);
    else if (prop.kind === 'body') this.#body(prop);
    else this.#drawer(prop);
    this.step(1);
  }

  /** True when the new value is for this same object, which then moves to it. */
  update(prop: Prop): boolean {
    const same = prop.kind === this.#prop.kind && prop.color === this.#prop.color
      && (prop.kind !== 'jar' || prop.pills === (this.#prop as Kind<'jar'>).pills)
      && (prop.kind !== 'drawer' || prop.label === (this.#prop as Kind<'drawer'>).label)
      && (prop.kind !== 'tower' || PropFigure.#sameTower(prop, this.#prop as Kind<'tower'>));
    if (same) this.#prop = prop;
    return same;
  }

  /** Lights one muscle group of a body. */
  light(lit: Muscle | null): void {
    if (this.#prop.kind === 'body' && this.#prop.lit !== lit) this.#prop = { ...this.#prop, lit };
  }

  static #sameTower(one: Kind<'tower'>, other: Kind<'tower'>): boolean {
    return one.height === other.height && one.floors.length === other.floors.length
      && one.floors.every(({ color }, index) => color === other.floors[index]?.color);
  }

  open(opened: boolean): void { this.#opened = opened; }

  step(rate: number): void {
    this.#open += ((this.#opened ? 1 : 0) - this.#open) * Math.min(1, rate);
    this.#follow(Math.min(1, rate));
  }

  #ampoule({ color }: Kind<'ampoule'>): void {
    const fluid = (opacity: number, radius: number) => {
      const geometry = new THREE.CylinderGeometry(radius, radius, 1, 40).translate(0, 0.5, 0);
      const mesh = part(geometry, solid(color, { transparent: opacity < 1, opacity }));
      mesh.position.y = FLOOR;
      return mesh;
    };
    const low = fluid(1, 0.47);
    const high = fluid(0.34, 0.475);
    this.object.add(
      low,
      high,
      part(lathe([[0, -1], [0.42, -1], [0.52, -0.97], [0.55, -0.88], [0.55, 0.34], [0.53, 0.44],
        [0.45, 0.54], [0.32, 0.61], [0.22, 0.68], [0.2, 0.76]], 64), glass()),
      // The crimped cap: rubber, metal ring, and the colored lid.
      part(new THREE.CylinderGeometry(0.27, 0.27, 0.24, 48), metal(), { at: [0, 0.88, 0] }),
      part(new THREE.CylinderGeometry(0.285, 0.285, 0.05, 48), metal(), { at: [0, 0.77, 0] }),
      part(new THREE.CylinderGeometry(0.24, 0.25, 0.1, 48), solid(color), { at: [0, 1.05, 0] }),
    );
    const shown = { low: 0, high: 0 };
    this.#follow = (rate) => {
      const goal = this.#prop as Kind<'ampoule'>;
      shown.low += (goal.low - shown.low) * rate;
      shown.high += (goal.high - shown.high) * rate;
      low.scale.y = Math.max(shown.low * BODY, 0.001);
      low.visible = shown.low > 0.004;
      // The lighter fluid is the other end of the range; with one number it has nothing to add.
      high.scale.y = Math.max(shown.high * BODY, 0.001);
      high.visible = shown.high - shown.low > 0.004;
    };
  }

  #dial({ color, low: hours }: Kind<'dial'>): void {
    const count = hours.length;
    const bars = (opacity: number) => {
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.15, 1, 0.14).translate(0, 0.5, 0),
        solid('#ffffff', { transparent: opacity < 1, opacity }),
        count,
      );
      this.object.add(mesh);
      return mesh;
    };
    const low = bars(1);
    const high = bars(0.32);
    const hand = new THREE.Group();
    hand.add(part(new THREE.BoxGeometry(0.035, 0.5, 0.05), metal(), { at: [0, 0.3, 0.14] }));
    this.object.add(
      part(new THREE.TorusGeometry(0.56, 0.035, 14, 72), metal()),
      part(new THREE.CylinderGeometry(0.54, 0.54, 0.06, 48), solid(DARK), { turn: [Math.PI / 2, 0, 0] }),
      capsule(color, { at: [0, 0, 0.14], turn: [0, 0, -Math.PI / 4] }),
      hand,
    );
    const shown = { low: hours.map(() => 0), high: hours.map(() => 0), hour: 0 };
    const rod = new THREE.Object3D();
    const lit = new THREE.Color(color);
    const rest = new THREE.Color(color).multiplyScalar(0.3);
    const lay = (mesh: THREE.InstancedMesh, values: number[], hour: number | null) => {
      values.forEach((value, index) => {
        const angle = (index / count) * Math.PI * 2;
        rod.position.set(Math.sin(angle) * 0.62, Math.cos(angle) * 0.62, 0);
        rod.rotation.z = -angle;
        rod.scale.set(1, Math.max(value * 0.62, 0.012), 1);
        rod.updateMatrix();
        mesh.setMatrixAt(index, rod.matrix);
        mesh.setColorAt(index, hour === null || index <= hour ? lit : rest);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    this.#follow = (rate) => {
      const goal = this.#prop as Kind<'dial'>;
      shown.low = shown.low.map((value, index) => value + ((goal.low[index] ?? 0) - value) * rate);
      shown.high = shown.high.map((value, index) => value + ((goal.high[index] ?? 0) - value) * rate);
      shown.hour += ((goal.hour ?? 0) - shown.hour) * rate;
      lay(low, shown.low, goal.hour);
      lay(high, shown.high, goal.hour);
      hand.visible = goal.hour !== null;
      hand.rotation.z = -(shown.hour / count) * Math.PI * 2;
    };
  }

  #jar({ color, pills }: Kind<'jar'>): void {
    this.object.add(
      part(lathe([[0, -0.95], [0.68, -0.95], [0.74, -0.85], [0.74, 0.5], [0.58, 0.7], [0.58, 0.82]]), glass()),
      part(new THREE.CylinderGeometry(0.64, 0.64, 0.28, 40), solid(color), { at: [0, 0.95, 0] }),
      ...Array.from({ length: Math.min(pills, 22) }, (_, index) => {
        const angle = index * 2.39996;
        const reach = index % 5 === 0 ? 0 : 0.42;
        return capsule(color, {
          at: [Math.cos(angle) * reach, -0.76 + Math.floor(index / 5) * 0.27, Math.sin(angle) * reach],
          turn: [Math.PI / 2 + Math.sin(index) * 0.35, 0, angle],
        });
      }),
    );
  }

  #drawer({ color, label }: Kind<'drawer'>): void {
    const face = new THREE.Group();
    const plate = PropFigure.#label(label);
    const front = solid(DARK);
    face.add(
      part(new THREE.BoxGeometry(2.18, 0.7, 0.12), front),
      part(new THREE.PlaneGeometry(1.7, 0.34), new THREE.MeshBasicMaterial({ map: plate }), { at: [0, 0.1, 0.065] }),
      part(new THREE.CapsuleGeometry(0.035, 0.34, 6, 12), metal(), { at: [0, -0.2, 0.12], turn: [0, 0, Math.PI / 2] }),
      part(new THREE.BoxGeometry(2.02, 0.06, 1.1), solid(color), { at: [0, -0.28, -0.6] }),
      part(new THREE.BoxGeometry(0.06, 0.5, 1.1), solid(color), { at: [-0.98, -0.06, -0.6] }),
      part(new THREE.BoxGeometry(0.06, 0.5, 1.1), solid(color), { at: [0.98, -0.06, -0.6] }),
      ...[-0.6, -0.2, 0.2, 0.6].map((x, index) => capsule(color, {
        at: [x, -0.06, -0.5], turn: [Math.PI / 2, 0, index * 0.9],
      })),
    );
    this.object.add(face);
    const own = new THREE.Color(DARK);
    const lit = new THREE.Color(color);
    this.#follow = () => {
      face.position.z = this.#open * 1.05;
      front.color.lerpColors(own, lit, this.#open * 0.75);
    };
  }

  /** A block that leaves slides out to the side, and the blocks above it come down. */
  #tower({ floors, height }: Kind<'tower'>): void {
    const each = (Math.max(height, 0.08) * 1.95) / Math.max(floors.length, 1);
    const blocks = floors.map(({ color, on }, index) => {
      const mesh = part(new THREE.BoxGeometry(1, 1, 1), solid(color));
      mesh.position.y = -0.97 + (index + 0.5) * each;
      this.object.add(mesh);
      return { mesh, here: on ? 1 : 0 };
    });
    this.#follow = (rate) => {
      const goal = (this.#prop as Kind<'tower'>).floors;
      let top = -0.97;
      blocks.forEach((block, index) => {
        block.here += ((goal[index]?.on ? 1 : 0) - block.here) * rate;
        const { mesh, here } = block;
        mesh.visible = here > 0.01;
        mesh.position.set((index % 2 ? 1 : -1) * (1 - here) * 1.1, top + (each * here) / 2, 0);
        mesh.scale.set(0.96 * here, Math.max(each * 0.88 * here, 0.001), 0.96 * here);
        mesh.rotation.y = (1 - here) * 1.2 + (index % 2 ? 0.05 : -0.05);
        top += each * here;
      });
    };
  }

  #plate(prop: Kind<'plate'>): void {
    const names = ['protein', 'carbohydrate', 'fat'] as const;
    const columns = names.map((name, index) => {
      const mesh = part(
        new THREE.CylinderGeometry(0.21, 0.21, 1, 40).translate(0, 0.5, 0),
        solid(macroColors[name]),
        { at: [(index - 1) * 0.52, -0.84, 0] },
      );
      this.object.add(mesh);
      return { name, mesh, shown: 0 };
    });
    this.object.add(
      part(lathe([[0, -0.94], [0.62, -0.94], [0.7, -0.9], [1.02, -0.78], [1.04, -0.75], [0.98, -0.75], [0.7, -0.85], [0, -0.86]], 72), solid('#eef4ff')),
      part(new THREE.TorusGeometry(1.02, 0.018, 10, 96), solid(prop.color), { at: [0, -0.76, 0], turn: [Math.PI / 2, 0, 0] }),
    );
    this.#follow = (rate) => {
      const goal = this.#prop as Kind<'plate'>;
      columns.forEach((column) => {
        column.shown += (Math.min(goal[column.name], 1) - column.shown) * rate;
        column.mesh.scale.y = Math.max(column.shown * 1.8, 0.001);
        column.mesh.visible = column.shown > 0.003;
      });
    };
  }

  #bar({ plates }: Kind<'bar'>): void {
    const rod = (radius: number, length: number) => part(
      new THREE.CylinderGeometry(radius, radius, length, 24),
      metal(),
      { turn: [0, 0, Math.PI / 2] },
    );
    this.object.add(rod(0.035, 3.3));
    const discs = Array.from({ length: PLATE_LIMIT }, (_, index) => {
      const mesh = part(
        lathe([[0.05, -0.045], [0.5, -0.045], [0.66, -0.045], [0.7, -0.03], [0.7, 0.03], [0.66, 0.045], [0.5, 0.045], [0.05, 0.045]], 56),
        solid('#ffffff'),
        { turn: [0, 0, Math.PI / 2] },
      );
      this.object.add(mesh);
      return { mesh, here: index < plates.length ? 1 : 0 };
    });
    const paint = new THREE.Color();
    this.#follow = (rate) => {
      const goal = (this.#prop as Kind<'bar'>).plates;
      discs.forEach((disc, index) => {
        const color = goal[index];
        // The outer plates arrive after the inner ones.
        disc.here += ((color ? 1 : 0) - disc.here) * Math.min(1, rate / (1 + index * 0.08));
        const { mesh, here } = disc;
        mesh.visible = here > 0.02;
        const place = platePlace(index, goal.length);
        mesh.position.x = place + Math.sign(place) * (1 - here) * 1.6;
        mesh.scale.setScalar(0.4 + here * 0.6);
        if (color) (mesh.material as THREE.MeshStandardMaterial).color.copy(paint.set(color));
      });
    };
    this.object.rotation.y = -0.5;
  }

  #body({ color }: Kind<'body'>): void {
    const skin = solid('#33466f', { roughness: 0.55 });
    const groups = muscles.map((muscle, index) => {
      const material = solid('#47608f', { roughness: 0.5 });
      const meshes = muscleShapes[muscle].map((own) => bodyPart(own, material));
      meshes.forEach((mesh) => { mesh.userData.muscle = index; });
      return { muscle, material, meshes, glow: 0 };
    });
    const figure = new THREE.Group();
    figure.add(...bodyShapes.map((own) => bodyPart(own, skin)), ...groups.flatMap(({ meshes }) => meshes));
    figure.scale.setScalar(0.72);
    this.object.add(figure);
    const rest = new THREE.Color('#47608f');
    const lit = new THREE.Color(color);
    this.#follow = (rate) => {
      const goal = this.#prop as Kind<'body'>;
      groups.forEach((group) => {
        const target = group.muscle === goal.lit ? 1 : (goal.also ?? []).includes(group.muscle) ? 0.45 : 0;
        group.glow += (target - group.glow) * rate;
        group.material.color.lerpColors(rest, lit, group.glow);
        group.material.emissive.copy(lit).multiplyScalar(group.glow * 0.35);
        group.meshes.forEach((mesh, index) => {
          const [x, y, z] = muscleShapes[group.muscle][index]!.size;
          const size = 1 + group.glow * 0.1;
          mesh.scale.set(x * size, y * size, z * size);
        });
      });
    };
  }

  /** The name on a drawer, drawn once as a picture. */
  static #label(text: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 128;
    const pen = canvas.getContext('2d');
    if (pen) {
      pen.fillStyle = '#eef4ff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.fillStyle = '#0b1220';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      let size = 70;
      do {
        pen.font = `600 ${size}px Inter, system-ui, sans-serif`;
        size -= 4;
      } while (size > 24 && pen.measureText(text).width > canvas.width - 40);
      pen.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
}

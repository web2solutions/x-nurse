import * as THREE from 'three';
import {
  macroColors, PLATE_LIMIT, platePlace, type BodySystem, type Look, type Muscle, type Prop,
  type Sex,
} from '../../../scene-layout';
import AtlasFigure from './atlas-figure';
import ColumnLabel from './column-label';
import { isDrink } from '../../../plate-layout';
import foodPiece, { vesselPiece } from './food-pieces';
import PackPiece from './pack-pieces';
import { MoleculeFigure } from './molecule-pieces';
import { PieceFigure, SealFigure } from './piece-pieces';
import {
  capsule, glass, lathe, metal, part, solid,
} from './figures';

type Kind<K extends Prop['kind']> = Extract<Prop, { kind: K }>;

const BODY = 1.26;
const FLOOR = -0.94;
const DARK = '#22335a';

/** One object that shows a published item. A new value moves it; it is never built again. */
export default class PropFigure {
  readonly object = new THREE.Group();

  /** Settles when the drawing can be shown; a body waits for its files. */
  ready: Promise<void> = Promise.resolve();

  #shown: readonly number[] | null = null;

  #atlas: AtlasFigure | null = null;

  #pack: PackPiece | null = null;

  #piece: PieceFigure | SealFigure | MoleculeFigure | null = null;

  #labels: ColumnLabel[] = [];

  #near = 1;

  /** Whose body is drawn; its places move with it. */
  #sex: Sex = 'men';

  #prop: Prop;

  /** Runs on every frame: carries the drawing to the values of the moment. */
  #follow: (rate: number) => void = () => {};

  constructor(prop: Prop) {
    this.#prop = prop;
    if (prop.kind === 'ampoule') this.#ampoule(prop);
    else if (prop.kind === 'dial') this.#dial(prop);
    else if (prop.kind === 'jar') this.#jar(prop);
    else if (prop.kind === 'tower') this.#tower(prop);
    else if (prop.kind === 'plate') this.#plate(prop);
    else if (prop.kind === 'bar') this.#bar(prop);
    else if (prop.kind === 'body') this.#body(prop);
    else if (prop.kind === 'pack') this.#item(prop);
    else if (prop.kind === 'piece') this.#pieceOf(prop);
    else if (prop.kind === 'molecule') this.#molecule(prop);
    else if (prop.kind === 'seal') this.#seal(prop);
    else this.#signals(prop);
    this.step(1);
  }

  /** True when the new value is for this same object, which then moves to it. */
  update(prop: Prop): boolean {
    // Another item has another label and another chain, so it is built again.
    if (prop.kind === 'pack' || prop.kind === 'piece' || prop.kind === 'seal'
      || prop.kind === 'molecule') {
      return prop === this.#prop;
    }
    const same = prop.kind === this.#prop.kind && prop.color === this.#prop.color
      && (prop.kind !== 'plate' || prop.food === (this.#prop as Kind<'plate'>).food)
      && (prop.kind !== 'jar' || prop.pills === (this.#prop as Kind<'jar'>).pills)
      && (prop.kind !== 'signals' || PropFigure.#samePlaces(prop.places, (this.#prop as Kind<'signals'>).places))
      && (prop.kind !== 'tower' || PropFigure.#sameTower(prop, this.#prop as Kind<'tower'>));
    if (same) this.#prop = prop;
    return same;
  }

  /** Lights one muscle group of a body. */
  light(lit: Muscle | null): void {
    if (this.#prop.kind === 'body' && this.#prop.lit !== lit) this.#prop = { ...this.#prop, lit };
  }

  /** Brings one signal of a body forward; null rests them all. */
  signal(lit: number | null): void {
    if (this.#prop.kind === 'signals' && this.#prop.lit !== lit) this.#prop = { ...this.#prop, lit };
  }

  /** Keeps the signals the same size on the screen when the camera comes closer. */
  near(share: number): void {
    this.#near = share;
  }

  /** Leaves only these signals of a body on it; null leaves all of them. */
  mark(shown: readonly number[] | null): void { this.#shown = shown; }

  /** Puts one system of a body in focus; null shows the whole body, and looks show its skin. */
  focus(system: BodySystem | null, sex: Sex = 'men', looks: readonly Look[] = []): Promise<void> {
    this.#sex = sex;
    return this.#atlas?.focus(system, sex, looks) ?? Promise.resolve();
  }

  dispose(): void {
    this.#atlas?.dispose();
    this.#pack?.dispose();
    this.#piece?.dispose();
    this.#labels.forEach((label) => label.dispose());
  }

  static #samePlaces(one: Kind<'signals'>['places'], other: Kind<'signals'>['places']): boolean {
    return one.map((place) => place?.slug).join() === other.map((place) => place?.slug).join();
  }

  static #sameTower(one: Kind<'tower'>, other: Kind<'tower'>): boolean {
    return one.height === other.height && one.floors.length === other.floors.length
      && one.floors.every(({ color }, index) => color === other.floors[index]?.color);
  }

  step(rate: number): void {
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

  #item(prop: Kind<'pack'>): void {
    const pack = new PackPiece(prop);
    this.#pack = pack;
    this.object.add(pack.object);
    this.#follow = () => pack.turn(performance.now() / 1000);
  }

  #pieceOf({
    color, name, note, beads, front,
  }: Kind<'piece'>): void {
    const piece = new PieceFigure(name, note, color, beads, front);
    this.#piece = piece;
    this.object.add(piece.object);
  }

  #molecule({
    color, name, note, source, beads, front,
  }: Kind<'molecule'>): void {
    const molecule = new MoleculeFigure(name, note, color, source, beads, front);
    this.#piece = molecule;
    this.ready = molecule.ready;
    this.object.add(molecule.object);
  }

  #seal({ color, grade }: Kind<'seal'>): void {
    const seal = new SealFigure(grade, color);
    this.#piece = seal;
    this.object.add(seal.object);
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
    // The food takes the front of its plate, and the columns stand behind it.
    const served = prop.food !== undefined;
    // A drink has no plate: it stands on the table, with the columns beside it.
    const drink = isDrink(prop.food);
    const [radius, apart, back, tallest] = served ? [0.13, 0.56, -0.5, 0.74] : [0.21, 0.52, 0, 1.8];
    const place = (index: number): [number, number, number] => (
      drink ? [-0.06 + index * 0.52, -0.94, -0.05] : [(index - 1) * apart, -0.84, back]
    );
    // Shorter columns leave room for a larger plate, still standing on the same floor.
    const table = new THREE.Group();
    if (served) {
      table.scale.setScalar(1.4);
      table.position.y = 0.376;
    }
    this.object.add(table);
    if (prop.food !== undefined) {
      const food = typeof prop.food === 'string' ? foodPiece(prop.food, 1) : vesselPiece(prop.food);
      const own = isDrink(prop.food) && prop.food.kind === 'shaker' ? 0.7 : 0.86;
      food.scale.setScalar(drink ? own : 0.66);
      food.position.fromArray(drink ? [-0.76, -0.94, 0.05] : [0, -0.85, 0.2]);
      table.add(food);
    }
    const columns = names.map((name, index) => {
      const mesh = part(
        new THREE.CylinderGeometry(radius, radius, 1, 40).translate(0, 0.5, 0),
        solid(macroColors[name]),
        { at: place(index) },
      );
      const label = new ColumnLabel();
      label.object.position.fromArray(place(index));
      this.#labels.push(label);
      table.add(mesh, label.object);
      return {
        name, mesh, label, shown: 0,
      };
    });
    if (!drink) table.add(
      part(lathe([[0, -0.94], [0.62, -0.94], [0.7, -0.9], [1.02, -0.78], [1.04, -0.75], [0.98, -0.75], [0.7, -0.85], [0, -0.86]], 72), solid('#eef4ff')),
      part(new THREE.TorusGeometry(1.02, 0.018, 10, 96), solid(prop.color), { at: [0, -0.76, 0], turn: [Math.PI / 2, 0, 0] }),
    );
    this.#follow = (rate) => {
      const goal = this.#prop as Kind<'plate'>;
      columns.forEach((column) => {
        column.shown += (Math.min(goal[column.name], 1) - column.shown) * rate;
        column.mesh.scale.y = Math.max(column.shown * tallest, 0.001);
        column.mesh.visible = column.shown > 0.003;
        column.label.object.visible = column.mesh.visible && goal.labels !== undefined;
        if (goal.labels) column.label.write(goal.labels[column.name]);
        column.label.object.position.y = column.mesh.position.y + column.mesh.scale.y + 0.05;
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

  /** The body of the atlas, at the size of the other figures. */
  #human(color: string): THREE.Group {
    const atlas = new AtlasFigure(color);
    this.#atlas = atlas;
    this.ready = atlas.focus(null);
    // Who draws the stage reads the failure from `ready`; nobody else has to.
    this.ready.catch(() => {});
    const figure = new THREE.Group();
    figure.add(atlas.object);
    figure.scale.setScalar(0.72);
    this.object.add(figure);
    return figure;
  }

  #body({ color }: Kind<'body'>): void {
    this.#human(color);
    this.#follow = (rate) => {
      const { lit, also } = this.#prop as Kind<'body'>;
      this.#atlas?.step(rate, lit, also);
    };
  }

  /** The body with one beating signal for each class group, drawn over whatever is before it. */
  #signals({ color, places, wide }: Kind<'signals'>): void {
    const figure = this.#human(color);
    const light = (opacity: number) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, depthTest: false,
      toneMapped: !wide,
    });
    const coreRadius = wide ? 0.046 : 0.022;
    const haloRadius = wide ? 0.1 : 0.055;
    const seen = new Map<string, number>();
    const points = places.flatMap((place, index) => {
      if (!place) return [];
      const core = part(new THREE.SphereGeometry(coreRadius, 24, 16), light(1));
      const halo = part(new THREE.SphereGeometry(haloRadius, 24, 16), light(wide ? 0.42 : 0.3));
      [core, halo].forEach((mesh, order) => { Object.assign(mesh, { renderOrder: 11 - order }); mesh.userData.index = index; });
      figure.add(core, halo);
      const key = `${place.men?.x},${place.men?.y},${place.men?.z}`;
      const stack = seen.get(key) ?? 0;
      seen.set(key, stack + 1);
      return [{
        index, place, core, halo, glow: 0, stack,
      }];
    });
    this.#follow = (rate) => {
      const now = performance.now() / 1000;
      const { lit } = this.#prop as Kind<'signals'>;
      this.#atlas?.step(rate);
      points.forEach((point, order) => {
        point.glow += ((point.index === lit ? 1 : 0) - point.glow) * rate;
        // The others step back while one is chosen, and never disappear.
        const spot = point.place[this.#sex];
        const there = spot !== null
          && (this.#shown === null || this.#shown.includes(point.index));
        [point.core, point.halo].forEach((mesh) => {
          Object.assign(mesh, { visible: there });
          if (spot) mesh.position.set(spot.x + point.stack * 0.045, spot.y, spot.z);
        });
        // A mark on the head stays small enough for the face to read.
        const head = spot !== null && spot.y > 1.15 ? 0.52 : 1;
        const rest = this.#near * head * (lit === null ? 1 : 0.55 + point.glow * 0.45);
        const beat = (now * 0.8 + order * 0.37) % 1;
        point.core.scale.setScalar(rest * (1 + point.glow * 0.5));
        point.halo.scale.setScalar(rest * (0.7 + beat * 0.9 + point.glow * 0.5));
        Object.assign(point.halo.material, { opacity: (1 - beat) * (0.3 + point.glow * 0.3) + 0.06 });
      });
    };
  }
}

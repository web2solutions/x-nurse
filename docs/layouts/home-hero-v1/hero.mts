// Layout prototype of the home opening (XNU-555). It is not product code: nothing in apps/ or
// packages/ imports it. Shapes come from packages/ui, so what is seen here is what can be built.
import * as THREE from '../../../packages/ui/node_modules/three';
import { RoomEnvironment } from '../../../packages/ui/node_modules/three/examples/jsm/environments/RoomEnvironment.js';
import foodPiece, { vesselPiece } from '../../../packages/ui/src/components/UI/scenes/food-pieces';
import domainFigure, { capsule, lathe, metal, part, solid } from '../../../packages/ui/src/components/UI/scenes/figures';
import PropFigure from '../../../packages/ui/src/components/UI/scenes/prop-figure';
import type { PlateShape } from '../../../packages/ui/src/plate-layout';

type Verb = 'eat' | 'take' | 'train';
type Mover = { object: THREE.Object3D; home: THREE.Vector3; from: THREE.Vector3; wait: number; float: number; spin: number };
type Tag = { at: THREE.Vector3; owner: THREE.Object3D; node: HTMLElement };
type Station = { verb: Verb; root: THREE.Group; movers: Mover[]; tags: Tag[]; age: number };

const verbs: Verb[] = ['eat', 'take', 'train'];
const colors: Record<Verb, string> = { eat: '#6ee7b7', take: '#38bdf8', train: '#fb923c' };
const stage = document.querySelector<HTMLElement>('#stage')!;
const labels = document.querySelector<HTMLElement>('#labels')!;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.domElement.setAttribute('aria-hidden', 'true');
stage.append(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#0b1220', 11.5, 21);
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
const generator = new THREE.PMREMGenerator(renderer);
scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

const sun = new THREE.DirectionalLight('#fff0d8', 2.3);
sun.position.set(-4.5, 7, 4.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 6;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
const rim = new THREE.DirectionalLight(colors.eat, 2.2);
rim.position.set(5, 3.4, -6);
const floor = part(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.45 }), { at: [0, -0.24, 0], turn: [-Math.PI / 2, 0, 0] });
floor.receiveShadow = true;
scene.add(sun, rim, floor);

const glowCanvas = document.createElement('canvas');
glowCanvas.width = 256; glowCanvas.height = 256;
const brush = glowCanvas.getContext('2d')!;
const fade = brush.createRadialGradient(128, 128, 0, 128, 128, 128);
fade.addColorStop(0, 'rgba(255,255,255,.9)'); fade.addColorStop(0.4, 'rgba(255,255,255,.28)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
brush.fillStyle = fade; brush.fillRect(0, 0, 256, 256);
const glow = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({
  map: new THREE.CanvasTexture(glowCanvas), color: colors.eat, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
}));
glow.rotation.x = -Math.PI / 2; glow.position.y = -0.235;
scene.add(glow);

const shaded = <T extends THREE.Object3D>(root: T): T => {
  root.traverse((node) => { if ((node as THREE.Mesh).isMesh) { node.castShadow = true; node.receiveShadow = true; } });
  return root;
};

function station(verb: Verb): Station {
  const root = new THREE.Group();
  scene.add(root);
  return { verb, root, movers: [], tags: [], age: 9 };
}

function put(to: Station, object: THREE.Object3D, home: [number, number, number], from: [number, number, number], wait: number, float = 0, spin = 0) {
  const mover = { object: shaded(object), home: new THREE.Vector3(...home), from: new THREE.Vector3(...from), wait, float, spin };
  object.position.copy(mover.home);
  to.root.add(object);
  to.movers.push(mover);
  return object;
}

function tag(to: Station, owner: THREE.Object3D, at: [number, number, number], name: string, value: string) {
  const node = document.createElement('span');
  node.className = 'tag';
  node.dataset.verb = to.verb;
  node.innerHTML = `<b>${name}</b> ${value}`;
  labels.append(node);
  to.tags.push({ owner, at: new THREE.Vector3(...at), node });
}

// Coma: a served plate and what is drunk with it. Values: published record, per 100 g.
const eat = station('eat');
const plate = part(lathe([[0, -0.2], [1.1, -0.2], [1.2, -0.17], [1.75, -0.03], [2.04, 0.1], [2.09, 0.14], [2.07, 0.17], [1.98, 0.155], [1.72, 0.06], [1.6, 0.015], [1.48, 0], [0, 0]], 96), solid('#ece6d8', { roughness: 0.22, clearcoat: 1, side: THREE.DoubleSide }));
put(eat, plate, [0, 0, 0], [0, 0, 0], 0);
const serve = (shape: PlateShape, size: number, x: number, z: number, wait: number) => put(eat, foodPiece(shape, size), [x, 0.02, z], [x, 2.1, z], wait);
const salmon = serve('salmon', 0.92, -0.62, 0.42, 0.1);
const broccoli = serve('broccoli', 0.72, 0.62, -0.66, 0.24);
serve('rice', 0.68, 0.78, 0.5, 0.36);
const egg = serve('egg', 0.62, -0.42, -0.86, 0.48);
serve('tomato', 0.4, 0.06, 1.2, 0.6);
serve('avocado', 0.5, 0.12, -0.12, 0.7);
const juice = put(eat, vesselPiece({ kind: 'glass', tone: '#f59a23' }), [2.5, -0.2, -0.9], [2.5, 3, -0.9], 0.5);
juice.scale.setScalar(1.25);
const berries = put(eat, foodPiece('strawberry', 0.62), [-2.55, -0.2, 0.9], [-2.55, 3, 0.9], 0.75);
const banana = put(eat, foodPiece('orange', 0.6), [2.5, -0.2, 0.95], [2.5, 3, 0.95], 0.85);
tag(eat, salmon, [-1.15, 0.5, 0.35], 'Salmão', '20 g proteína');
tag(eat, broccoli, [0.45, 1.0, 0], 'Brócolis', '34 kcal');
tag(eat, egg, [-0.6, 0.75, -0.3], 'Ovo de Galinha', '13 g proteína');
void berries; void banana;

// Tome: a peptide in its vial, its chain, and capsules of the supplement shelf.
const take = station('take');
const chain = domainFigure('peptide', colors.take);
chain.scale.setScalar(1.15);
put(take, chain, [0.1, 2.35, -0.6], [-5, 2.35, -0.6], 0.1, 0.09, 0.25);
const vial = new PropFigure({ kind: 'pack', color: '#38bdf8', form: 'vial', label: ['BPC-157', '15 aa', 'Peptídeo'], beads: [] } as never).object;
const vialBox = new THREE.Box3().setFromObject(vial);
const vialRoot = new THREE.Group(); vialRoot.add(vial); vial.position.y -= vialBox.min.y;
vialRoot.scale.setScalar(1.9 / (vialBox.max.y - vialBox.min.y));
put(take, vialRoot, [-0.95, -0.22, 0.35], [-0.95, 4, 0.35], 0.2);
const jar = new THREE.Group(); const jarBody = domainFigure('supplement', '#34d399'); jarBody.position.y = 0.95; jar.add(jarBody); jar.scale.setScalar(0.86);
put(take, jar, [0.95, -0.22, -0.1], [0.95, 4, -0.1], 0.35);
const oil = new THREE.Group(); const oilBody = domainFigure('steroid', '#e39bff'); oilBody.position.y = 1; oil.add(oilBody); oil.scale.setScalar(0.66);
put(take, oil, [2.4, -0.22, 0.4], [2.4, 4, 0.4], 0.5);
([[-0.1, 1.25, 1.5], [0.42, 1.45, 0.4], [1.35, 1.3, 2.4], [-2, 0.9, 0.9], [-1.75, 1.25, 2.6]] as const).forEach(([x, z, turn], index) => (
  put(take, new THREE.Group().add(capsule(index % 2 ? '#34d399' : '#818cf8', { turn: [Math.PI / 2, 0, turn] })), [x, -0.06, z], [x, 3.6, z], 0.55 + index * 0.09)
));
const blister = new THREE.Group().add(
  part(new THREE.BoxGeometry(1.15, 0.05, 0.78), metal('#cfd8e8')),
  ...[-0.36, 0, 0.36].flatMap((x) => [-0.18, 0.18].map((z) => part(new THREE.SphereGeometry(0.13, 24, 14).scale(1, 0.62, 1), solid('#f59e0b'), { at: [x, 0.05, z] }))),
);
blister.rotation.set(0.12, -0.35, 0);
put(take, blister, [1.95, -0.1, 1.6], [1.95, 2.6, 1.6], 0.7);
tag(take, blister, [0.3, -0.75, 0.2], 'Controle de danos', '70 fichas');
tag(take, vialRoot, [-1.05, 1.0, 0], 'BPC-157', '15 aminoácidos');
tag(take, chain, [-0.9, 0.95, 0], 'Peptídeos', '101 fichas');
tag(take, jar, [0.75, 2.0, 0], 'Suplementos', '333 fichas');

// Treine: a loaded bar on the floor, with two dumbbells and a kettlebell.
const train = station('train');
const bar = new THREE.Group();
bar.add(part(new THREE.CylinderGeometry(0.055, 0.055, 5.4, 24), metal(), { turn: [0, 0, Math.PI / 2] }));
const disc = (radius: number, width: number, tone: string) => {
  const group = new THREE.Group();
  group.add(
    part(lathe([[0.1, -width / 2], [radius * 0.55, -width / 2], [radius * 0.6, -width * 0.3], [radius * 0.84, -width * 0.3], [radius * 0.88, -width / 2], [radius, -width * 0.4], [radius, width * 0.4], [radius * 0.88, width / 2], [radius * 0.84, width * 0.3], [radius * 0.6, width * 0.3], [radius * 0.55, width / 2], [0.1, width / 2]], 72), solid(tone, { roughness: 0.5, clearcoat: 0.3, side: THREE.DoubleSide }), { turn: [0, 0, Math.PI / 2] }),
    part(new THREE.CylinderGeometry(0.16, 0.16, width * 1.08, 32), metal(), { turn: [0, 0, Math.PI / 2] }),
  );
  return group;
};
put(train, bar, [0, 0.86, -0.5], [0, 0.86, -0.5], 0);
([[1.08, 0.24, '#fb923c'], [0.92, 0.2, '#2f6fed'], [0.7, 0.17, '#f1f5f9']] as const).forEach(([radius, width, tone], index) => [-1, 1].forEach((side) => {
  const x = side * (1.52 + index * 0.27);
  put(train, disc(radius, width, tone), [x, 0.86, -0.5], [x + side * 4, 0.86, -0.5], 0.15 + index * 0.16);
}));
const dumbbell = () => new THREE.Group().add(
  part(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 20), metal(), { turn: [0, 0, Math.PI / 2] }),
  ...[-1, 1].map((side) => part(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 6), solid('#25324f', { roughness: 0.6 }), { at: [side * 0.5, 0, 0], turn: [Math.PI / 6, 0, Math.PI / 2] })),
);
const first = put(train, dumbbell(), [-0.75, 0.04, 1.15], [-0.75, 3.4, 1.15], 0.6); first.rotation.y = 0.35;
const kettle = new THREE.Group().add(
  part(new THREE.SphereGeometry(0.46, 40, 28), solid('#fb923c', { roughness: 0.45 }), { at: [0, 0.42, 0] }),
  part(new THREE.TorusGeometry(0.27, 0.075, 18, 44, Math.PI * 1.25), metal('#8c9ab5'), { at: [0, 0.98, 0], turn: [0, 0, -Math.PI * 0.125] }),
);
put(train, kettle, [0.85, -0.22, 1.1], [0.85, 3.4, 1.1], 0.75);
tag(train, bar, [0, 0.35, 0], 'Exercícios', '152 no catálogo');
tag(train, kettle, [1.15, 0.55, 0], 'Programas', '4 prontos');

const stations = [eat, take, train];
let active = 0;
let spin = 0;
let pointerX = 0; let pointerY = 0;
const out = (value: number) => 1 - (1 - value) ** 3;
const settle = (value: number) => (value >= 1 ? 1 : out(value) + Math.sin(value * Math.PI * 2.4) * 0.035 * (1 - value));

/** The opening is born finished, like its poster. Movement starts only when a verb is chosen. */
function choose(index: number, plays = true) {
  active = index;
  stations[index]!.age = still || !plays ? 9 : 0;
  document.documentElement.style.setProperty('--act', colors[verbs[index]!]);
  document.querySelectorAll<HTMLElement>('[data-choose]').forEach((node) => node.setAttribute('aria-pressed', String(Number(node.dataset.choose) === index)));
  document.querySelectorAll<HTMLElement>('[data-shelf]').forEach((node) => node.classList.toggle('on', Number(node.dataset.shelf) === index));
}
document.querySelectorAll<HTMLElement>('[data-choose]').forEach((node) => node.addEventListener('click', () => choose(Number(node.dataset.choose))));
addEventListener('pointermove', (event) => { pointerX = event.clientX / innerWidth - 0.5; pointerY = event.clientY / innerHeight - 0.5; });
let drag: number | null = null;
renderer.domElement.addEventListener('pointerdown', (event) => { drag = event.clientX; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (event) => { if (drag !== null) { spin += (event.clientX - drag) * 0.008; drag = event.clientX; } });

function fit() {
  const { clientWidth: width, clientHeight: height } = stage;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  const wide = width > 900;
  // The words take the left; the scene keeps its middle on the right.
  if (wide) camera.setViewOffset(width, height, -width * 0.21, -height * 0.015, width, height);
  else camera.clearViewOffset();
  camera.userData.far = wide ? 10.6 : 12.4;
  camera.updateProjectionMatrix();
}
new ResizeObserver(fit).observe(stage); fit();

const slots: Record<string, { at: THREE.Vector3; size: number }> = {
  0: { at: new THREE.Vector3(0, 0, 0), size: 1 },
  1: { at: new THREE.Vector3(3.5, 0, -5.4), size: 0.84 },
  2: { at: new THREE.Vector3(-1.5, 0, -6.6), size: 0.8 },
};
stations.forEach(({ root }, index) => { const slot = slots[index]!; root.position.copy(slot.at); root.scale.setScalar(slot.size); });
const accent = new THREE.Color(); const place = new THREE.Vector3();
let last = performance.now();
let seconds = 0;
function draw(now: number) {
  const step = Math.min(0.05, (now - last) / 1000); last = now; if (!still) seconds += step;
  accent.set(colors[verbs[active]!]);
  rim.color.lerp(accent, step * 3); glow.material.color.lerp(accent, step * 3);
  const { far } = camera.userData as { far: number };
  camera.position.lerp(place.set(pointerX * (still ? 0 : 1.3), 4.7 - pointerY * (still ? 0 : 0.7), far), still ? 1 : step * 3);
  camera.lookAt(0, 0.78, 0);
  stations.forEach((one, index) => {
    const slot = slots[(index - active + 3) % 3]!;
    const rate = still ? 1 : Math.min(1, step * 3.6);
    one.root.position.lerp(slot.at, rate);
    one.root.scale.setScalar(one.root.scale.x + (slot.size - one.root.scale.x) * rate);
    const turn = index === active ? Math.sin(seconds * 0.35) * 0.16 + spin : 0;
    one.root.rotation.y += (turn - one.root.rotation.y) * rate;
    one.age += step;
    one.movers.forEach((mover) => {
      const share = still ? 1 : settle(THREE.MathUtils.clamp((one.age - mover.wait) / 0.85, 0, 1));
      mover.object.position.lerpVectors(mover.from, mover.home, share);
      if (mover.float) mover.object.position.y += Math.sin(seconds * 1.1) * mover.float;
      if (mover.spin) mover.object.rotation.x = seconds * mover.spin;
    });
    one.tags.forEach(({ owner, at, node }) => {
      place.copy(at); owner.getWorldPosition(new THREE.Vector3()); one.root.updateWorldMatrix(true, true);
      place.copy(at).add(owner.position).applyMatrix4(one.root.matrixWorld).project(camera);
      const half = node.offsetWidth / 2 + 12;
      const x = THREE.MathUtils.clamp(((place.x + 1) / 2) * stage.clientWidth, half, stage.clientWidth - half);
      node.style.transform = `translate(${x}px, ${((1 - place.y) / 2) * stage.clientHeight}px) translate(-50%, -100%)`;
      node.classList.toggle('on', index === active && one.age > 1.3);
    });
  });
  renderer.render(scene, camera);
  requestAnimationFrame(draw);
}
choose(0, false);
camera.position.set(0, 4.7, (camera.userData as { far: number }).far);
requestAnimationFrame(draw);

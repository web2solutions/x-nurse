/// <reference lib="dom" />
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import AtlasFigure from '@x-nurse/ui/atlas-figure';
import { bodySystems, type BodySystem } from '@x-nurse/ui/scene-layout';

/** The flat drawing is 100 wide and 122 tall, with 37 units for one of the scene (`outline.ts`). */
const UNIT = 6;

const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(100 * UNIT, 122 * UNIT);
const camera = new THREE.OrthographicCamera(-50 / 37, 50 / 37, 61 / 37, -61 / 37, 0.1, 20);
camera.position.z = 8;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
  new RoomEnvironment(),
  0.04,
).texture;
scene.environmentIntensity = 0.34;
const key = new THREE.DirectionalLight('#fff3e6', 2.4);
key.position.set(2.5, 4, 5);
const edge = new THREE.DirectionalLight('#6ea8ff', 2);
edge.position.set(-4, 2, -4);
scene.add(new THREE.HemisphereLight('#dfe9ff', '#1a2340', 0.9), key, edge);

/** One picture of the body, as a WebP data address. */
async function picture(
  system: BodySystem | null,
  turn: number,
  dressed = false,
): Promise<string> {
  const figure = new AtlasFigure('#34d399', dressed);
  await figure.focus(system);
  // The glass settles after its flare.
  for (let step = 0; step < 20; step += 1) figure.step(1);
  figure.object.rotation.y = turn;
  scene.add(figure.object);
  renderer.render(scene, camera);
  scene.remove(figure.object);
  return renderer.domElement.toDataURL('image/webp', 0.82);
}

const shots: [string, BodySystem | null, number, boolean?][] = [
  ['pessoa', null, 0, true],
  ['frente', null, 0], ['costas', null, Math.PI],
  ...bodySystems.map((system): [string, BodySystem, number] => [system, system, 0]),
];
// One after the other: they share the renderer.
Object.assign(window, {
  pictures: () => shots.reduce<Promise<[string, string][]>>(
    async (before, [name, system, turn, dressed]) => [
      ...await before, [name, await picture(system, turn, dressed)],
    ],
    Promise.resolve([]),
  ),
});

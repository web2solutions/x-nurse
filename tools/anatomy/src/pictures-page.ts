/// <reference lib="dom" />
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import AtlasFigure from '@x-nurse/ui/atlas-figure';
import {
  bodySystems, type BodySystem, type Look, type Sex,
} from '@x-nurse/ui/scene-layout';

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

type Shot = {
  system?: BodySystem | null; turn?: number; sex?: Sex; look?: Look;
};

/** One picture of the body, as a WebP data address. */
async function picture({
  system = null, turn = 0, sex = 'men', look,
}: Shot): Promise<string> {
  const figure = new AtlasFigure('#34d399');
  await figure.focus(system, sex, look ? [look] : []);
  // The skin is drawn from closer, so its picture has more points.
  renderer.setSize(100 * UNIT * (look ? 2 : 1), 122 * UNIT * (look ? 2 : 1));
  // The glass settles after its flare.
  for (let step = 0; step < 20; step += 1) figure.step(1);
  figure.object.rotation.y = turn;
  scene.add(figure.object);
  renderer.render(scene, camera);
  scene.remove(figure.object);
  return renderer.domElement.toDataURL('image/webp', 0.82);
}

const looks = ['hairline', 'crown', 'spots', 'hair'] as const;
const shots = ([['men', ''], ['women', 'women-']] as const).flatMap(([sex, start]): [string, Shot][] => [
  [`${start}frente`, { sex }],
  ...sex === 'men' ? [['costas', { turn: Math.PI }] as [string, Shot]] : [],
  ...bodySystems.map((system): [string, Shot] => [`${start}${system}`, { system, sex }]),
  ...looks.map((look): [string, Shot] => [`${start}pele-${look}`, { look, sex }]),
  [`${start}pele-spots-costas`, { look: 'spots', sex, turn: Math.PI }],
]);
// One after the other: they share the renderer.
Object.assign(window, {
  pictures: () => shots.reduce<Promise<[string, string][]>>(
    async (before, [name, shot]) => [
      ...await before, [name, await picture(shot)],
    ],
    Promise.resolve([]),
  ),
});

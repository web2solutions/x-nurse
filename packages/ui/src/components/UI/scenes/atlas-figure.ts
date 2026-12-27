import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { atlasFile } from '../../../atlas-files';
import {
  dressPerson, growHair, looksOf, lookUniforms, type LookUniforms,
} from './atlas-person';
import {
  muscles, type BodySystem, type Look, type Muscle, type Sex,
} from '../../../scene-layout';

type File = `${'' | 'women-'}${BodySystem | 'skin' | 'person'}`;
/** Where the files of each body start (decision 0051). */
const own: Record<Sex, '' | 'women-'> = { men: '', women: 'women-' };

/** The natural color of each tissue: color, roughness, and the light that seems to pass it. */
const tones: Record<string, [string, number, number]> = {
  muscle: ['#8a3027', 0.55, 0.14], tendon: ['#cdbd9d', 0.45, 0.14], diaphragm: ['#93301f', 0.5, 0.18],
  bone: ['#cbb995', 0.6, 0.08], tooth: ['#ece4d2', 0.25, 0.1], cartilage: ['#c3c7bd', 0.42, 0.14],
  artery: ['#c3201c', 0.32, 0.25], vein: ['#2f56a8', 0.34, 0.25], heart: ['#a52a26', 0.34, 0.3],
  lung: ['#dc9a92', 0.5, 0.45], airway: ['#e6d9cf', 0.38, 0.25],
  liver: ['#7a2f21', 0.3, 0.25], bile: ['#5d8a3a', 0.3, 0.25], gullet: ['#c97468', 0.42, 0.3],
  stomach: ['#d9776b', 0.34, 0.35], pancreas: ['#e0b27a', 0.45, 0.3], small: ['#e79a92', 0.36, 0.4],
  large: ['#c5684e', 0.38, 0.35], kidney: ['#8d3a2e', 0.32, 0.3], bladder: ['#dba37c', 0.36, 0.35],
  duct: ['#e3c08f', 0.4, 0.3], brain: ['#dfb0a4', 0.46, 0.35], cerebellum: ['#c98f86', 0.48, 0.3],
  stem: ['#e6c9a8', 0.45, 0.3], nerve: ['#f2d36b', 0.4, 0.3], eye: ['#f4f1ea', 0.15, 0.1], iris: ['#3f2a1c', 0.12, 0.1], pupil: ['#070504', 0.08, 0],
  lid: ['#a8584c', 0.5, 0.2], lip: ['#96413a', 0.42, 0.22], ear: ['#b3695a', 0.5, 0.25], nose: ['#a8584c', 0.5, 0.2],
  penis: ['#c98a7c', 0.42, 0.3], ovary: ['#e8d3c4', 0.4, 0.35], tube: ['#d98a80', 0.4, 0.35], uterus: ['#c4584f', 0.36, 0.35], cervix: ['#dd8f86', 0.36, 0.35],
  fat: ['#cfa968', 0.55, 0.2], breast: ['#b97c62', 0.5, 0.25], lobe: ['#d98c7a', 0.45, 0.3], milk: ['#efe3c8', 0.4, 0.3], areola: ['#a8604f', 0.55, 0.2],
  gland: ['#f0b45a', 0.35, 0.4], thymus: ['#e5a99a', 0.45, 0.35], adrenal: ['#eec05c', 0.35, 0.35],
  thyroid: ['#c8493d', 0.35, 0.35], testis: ['#e4bfa9', 0.4, 0.35], prostate: ['#cf8a78', 0.4, 0.3],
};

const noise = `
float atlasHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float atlasNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(atlasHash(i), atlasHash(i + vec3(1,0,0)), f.x), mix(atlasHash(i + vec3(0,1,0)), atlasHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(atlasHash(i + vec3(0,0,1)), atlasHash(i + vec3(1,0,1)), f.x), mix(atlasHash(i + vec3(0,1,1)), atlasHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 atlasBump(vec3 view, vec3 normal, float height, float strength) {
  vec3 sx = dFdx(view); vec3 sy = dFdy(view);
  vec3 rx = cross(sy, normal); vec3 ry = cross(normal, sx);
  float det = dot(sx, rx);
  vec3 grad = sign(det) * (dFdx(height) * rx + dFdy(height) * ry);
  return normalize(abs(det) * normal - strength * grad);
}`;

/** Light at the edge, as on wet tissue, and the grain of the tissue itself. */
const tissue = (tone: string): THREE.MeshPhysicalMaterial => {
  const [color, roughness, glow] = tones[tone] ?? tones.muscle!;
  const fibrous = tone === 'muscle' || tone === 'diaphragm';
  const plain = ['eye', 'iris', 'pupil'].includes(tone);
  const material = new THREE.MeshPhysicalMaterial({
    side: plain ? THREE.DoubleSide : THREE.FrontSide,
    color, roughness, vertexColors: true, clearcoat: tone === 'bone' ? 0.04 : 0.3, clearcoatRoughness: 0.42,
    sheen: glow, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffd9c4'), 0.6), sheenRoughness: 0.5,
  });
  const grain = tone === 'bone' ? 26 : 38;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader, {
      vertexShader: shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vOwn;${fibrous ? '\nattribute vec4 _fiber;\nvarying vec4 vFiber;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOwn = position * 2.0;${fibrous ? '\nvFiber = _fiber;' : ''}`),
      fragmentShader: shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vOwn;${fibrous ? '\nvarying vec4 vFiber;' : ''}${noise}`)
        .replace('#include <color_fragment>', fibrous ? `#include <color_fragment>
vec3 grainAt = vFiber.xyz * 2.0;
float turn = length(fwidth(grainAt.xy));
float fine = 1.0 - smoothstep(0.25, 0.9, turn * 190.0);
float coarse = 1.0 - smoothstep(0.35, 1.0, turn * 58.0);
float bundle = mix(0.5, atlasNoise(vec3(grainAt.xy * 58.0, grainAt.z * 4.0)), coarse);
float strand = mix(0.5, atlasNoise(vec3(grainAt.xy * 190.0, grainAt.z * 9.0)), fine);
float fiberHeight = bundle * 0.6 + strand * 0.4;
float tip = smoothstep(0.35, 0.95, vFiber.w + (fiberHeight - 0.5) * 0.5);
diffuseColor.rgb *= 0.5 + 0.8 * fiberHeight;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.64, 0.50) * (0.7 + 0.4 * strand) * vColor.rgb, tip * 0.9);`
          : `#include <color_fragment>
float fiberHeight = atlasNoise(vOwn * ${grain}.0) * 0.6 + atlasNoise(vOwn * ${grain * 3}.0) * 0.4;
diffuseColor.rgb *= ${plain ? '0.95 + 0.1' : '0.84 + 0.3'} * fiberHeight;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = atlasBump(-vViewPosition, normal, fiberHeight, ${fibrous ? '0.010' : plain ? '0.0006' : '0.004'});`),
    });
  };
  material.customProgramCacheKey = () => `atlas-${fibrous}-${grain}-${plain}`;
  return material;
};

/** The skin as an X-ray: only its edges catch the light. */
const shellMaterial = (color: string): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 1 } },
  vertexShader: `varying vec3 vNormalView; varying vec3 vView;
void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); vNormalView = normalize(normalMatrix * normal); vView = normalize(-at.xyz); gl_Position = projectionMatrix * at; }`,
  fragmentShader: `uniform vec3 uColor; uniform float uPower; varying vec3 vNormalView; varying vec3 vView;
void main() { float rim = 1.0 - abs(dot(normalize(vNormalView), normalize(vView))); float light = pow(rim, 1.7) * 0.48 + 0.28; gl_FragColor = vec4(uColor * light * uPower, light * uPower); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const files = new Map<File, Promise<THREE.Group>>();
/** Each file is read once a visit; every figure shares its geometry. */
const fileOf = (file: File): Promise<THREE.Group> => {
  const known = files.get(file);
  if (known) return known;
  const loading = loader.loadAsync(atlasFile(`${file}.glb`)).then(({ scene }) => scene);
  files.set(file, loading);
  loading.catch(() => files.delete(file));
  return loading;
};

type Lit = { muscle: Muscle; materials: { material: THREE.MeshPhysicalMaterial; rest: THREE.Color }[]; glow: number };

/** The human body of the public scenes, from the reduced atlas, one system at a time. */
export default class AtlasFigure {
  readonly object = new THREE.Group();

  readonly #shell = shellMaterial('#8fb7ff');

  readonly #systems = new Map<File, THREE.Group>();

  readonly #materials = new Map<string, THREE.MeshPhysicalMaterial>();

  readonly #accent: THREE.Color;

  readonly #skins = new Map<Sex, THREE.Group>();

  readonly #people = new Map<Sex, THREE.Group>();

  readonly #photos: THREE.Material[] = [];

  readonly #looks = lookUniforms();

  /** What the skin shows at the end; the change grows to it. */
  #look: readonly Look[] = [];

  #lit: Lit[] = [];

  /** The last choice, by identity: an older one that arrives late does nothing. */
  #focus: object | null = null;

  #power = 0;

  #gone = false;

  constructor(accent: string) {
    this.#accent = new THREE.Color(accent);
  }

  /**
   * Shows one system inside the glass body of a man or a woman. Null shows the whole model: its
   * muscles and bones. Looks show the body with its skin, and those collaterals on it.
   */
  async focus(system: BodySystem | null, sex: Sex = 'men', looks: readonly Look[] = []): Promise<void> {
    const turn = {};
    this.#focus = turn;
    if (looks.length) {
      await this.#loadPerson(sex);
      if (this.#gone || this.#focus !== turn) return;
      [this.#systems, this.#skins].forEach((list) => {
        list.forEach((group) => { Object.assign(group, { visible: false }); });
      });
      this.#people.forEach((person, name) => {
        Object.assign(person, { visible: name === sex });
        growHair(person, looks.includes('hair'));
      });
      this.#look = looks;
      return;
    }
    const shown = system ?? 'muscular';
    const file: File = `${own[sex]}${shown}`;
    await Promise.all([this.#loadSkin(sex), this.#load(file)]);
    // A later choice may have arrived while the files were on their way.
    if (this.#gone || this.#focus !== turn) return;
    this.#people.forEach((person) => { Object.assign(person, { visible: false }); });
    this.#look = [];
    this.#systems.forEach((group, name) => {
      Object.assign(group, { visible: name === file });
      // Thin organs, such as nerves and vessels, stay lit enough to read on the dark stage.
      const glow = name === file && shown !== 'muscular' ? 0.48 : 0;
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const material = object.material;
        if (!(material instanceof THREE.MeshPhysicalMaterial)) return;
        if (glow > 0) material.emissive.copy(material.color);
        material.emissiveIntensity = glow > 0 ? glow : 1;
      });
    });
    this.#skins.forEach((skin, name) => { Object.assign(skin, { visible: name === sex }); });
    this.#power = shown === 'muscular' ? 0 : 1;
    // The glass flares and settles, so a change of system is seen.
    this.#shell.uniforms.uPower!.value = this.#power + 0.9;
  }

  /** Carries the colors to the chosen training groups; `also` glows softer. */
  step(rate: number, lit: Muscle | null = null, also: readonly Muscle[] = []): void {
    const power = this.#shell.uniforms.uPower!;
    power.value += (this.#power - power.value) * rate * 0.6;
    (Object.entries(looksOf) as [Look, keyof LookUniforms | null][]).forEach(([look, name]) => {
      if (!name) return;
      const uniform = this.#looks[name];
      uniform.value += ((this.#look.includes(look) ? 1 : 0) - uniform.value) * rate * 0.4;
    });
    const some = lit !== null || also.length > 0;
    this.#lit.forEach((group) => {
      const goal = group.muscle === lit ? 1 : also.includes(group.muscle) ? 0.5 : 0;
      group.glow += (goal - group.glow) * rate;
      group.materials.forEach(({ material, rest }) => {
        material.color.copy(rest).multiplyScalar(some ? 0.62 : 1).lerp(this.#accent, group.glow * 0.85);
        material.emissive.copy(this.#accent).multiplyScalar(group.glow * 0.22);
      });
    });
  }

  dispose(): void {
    this.#gone = true;
    this.#materials.forEach((material) => material.dispose());
    this.#photos.forEach((material) => material.dispose());
    this.#shell.dispose();
    this.object.clear();
  }

  #material(tone: string, group = ''): THREE.MeshPhysicalMaterial {
    const key = `${tone}|${group}`;
    const known = this.#materials.get(key);
    if (known) return known;
    const material = tissue(tone);
    this.#materials.set(key, material);
    const muscle = muscles.find((name) => name === group);
    if (muscle) {
      const entry = this.#lit.find((known) => known.muscle === muscle) ?? { muscle, materials: [], glow: 0 };
      if (!this.#lit.includes(entry)) this.#lit.push(entry);
      entry.materials.push({ material, rest: material.color.clone() });
    }
    return material;
  }

  async #loadSkin(sex: Sex): Promise<void> {
    if (this.#skins.has(sex)) return;
    const skin = (await fileOf(`${own[sex]}skin`)).clone();
    if (this.#gone || this.#skins.has(sex)) return;
    skin.visible = false;
    this.#skins.set(sex, skin);
    skin.traverse((object) => {
      if (object instanceof THREE.Mesh) Object.assign(object, { material: this.#shell, renderOrder: 5, raycast: () => {} });
    });
    this.object.add(skin);
  }

  async #loadPerson(sex: Sex): Promise<void> {
    if (this.#people.has(sex)) return;
    const name = `${own[sex]}person` as const;
    const person = (await fileOf(name)).clone();
    const photos = await dressPerson(person, name, this.#looks);
    if (this.#gone || this.#people.has(sex)) {
      photos.forEach((material) => material.dispose());
      return;
    }
    person.visible = false;
    this.#people.set(sex, person);
    this.#photos.push(...photos);
    this.object.add(person);
  }

  async #load(system: File): Promise<void> {
    if (this.#systems.has(system)) return;
    const group = (await fileOf(system)).clone();
    if (this.#gone || this.#systems.has(system)) return;
    group.visible = false;
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const { tone, group: trained } = object.userData as { tone: string; group?: string };
      const index = muscles.findIndex((name) => name === trained);
      if (index >= 0) object.userData.muscle = index;
      Object.assign(object, { material: this.#material(tone, trained), castShadow: true, receiveShadow: true });
    });
    this.#systems.set(system, group);
    this.object.add(group);
  }
}

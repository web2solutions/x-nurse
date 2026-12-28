import * as THREE from 'three';
import { atlasFile } from '../../../atlas-files';
import type { Look } from '../../../scene-layout';

/** How much of each outer collateral the skin and the hair show, from 0 to 1 (023/FR-023). */
export const lookUniforms = () => ({ uFront: { value: 0 }, uTop: { value: 0 }, uSpots: { value: 0 } });
export type LookUniforms = ReturnType<typeof lookUniforms>;

/** The uniform that each look moves; hair that grows is a part of the body and not a shade. */
export const looksOf: Record<Look, keyof LookUniforms | null> = {
  hairline: 'uFront', crown: 'uTop', spots: 'uSpots', hair: null, skin: null,
};

const cells = `
vec3 personHash(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
// The nearest spot: how far it is, in its own size, and how ripe it is.
vec2 personSpot(vec3 at, float share) {
  vec3 cell = floor(at); vec2 best = vec2(9.0, 0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 own = cell + vec3(x, y, z); vec3 seed = personHash(own); vec3 more = personHash(own + 17.3);
    if (more.x > share) continue;
    float far = length(at - own - 0.2 - seed * 0.6) / (0.16 + 0.24 * more.y);
    if (far < best.x) best = vec2(far, more.z);
  }
  return best;
}
float personFine(vec2 at) { return fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453); }
vec3 personBump(vec3 view, vec3 normal, float height) {
  vec3 sx = dFdx(view); vec3 sy = dFdy(view); vec3 rx = cross(sy, normal); vec3 ry = cross(normal, sx); float det = dot(sx, rx);
  return normalize(abs(det) * normal - sign(det) * (dFdx(height) * rx + dFdy(height) * ry));
}`;

type SkinMaps = { normal: THREE.Texture; rough: THREE.Texture };

/** Skin with its clothes: the photograph, the pores, and the spots of acne. */
function skinMaterial(
  photo: THREE.Texture,
  look: LookUniforms,
  maps?: SkinMaps,
): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    map: photo,
    vertexColors: true,
    roughness: 0.62,
    sheen: 0.18,
    sheenColor: new THREE.Color('#e8b39a'),
    sheenRoughness: 0.62,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
    ...(maps
      ? { normalMap: maps.normal, roughnessMap: maps.rough }
      : { bumpMap: photo, bumpScale: 0.28 }),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look);
    Object.assign(shader, {
      vertexShader: shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position * 2.0;'),
      fragmentShader: shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vOwn; uniform float uSpots;${cells}`)
        .replace('#include <color_fragment>', `
float cloth = smoothstep(0.485, 0.515, vColor.a);
float weave = 0.9 + 0.1 * sin(vOwn.x * 900.0) * sin(vOwn.y * 900.0);
// Red light goes deeper into skin than blue, so its folds turn warm and not gray.
vec3 lit = pow(diffuseColor.rgb, vec3(1.06, 1.08, 1.10)) * vec3(0.98, 0.96, 0.94);
float raised = 0.0; float wet = 0.0;
float share = uSpots * vColor.g * (1.0 - cloth);
if (share > 0.02) {
  vec2 big = personSpot(vOwn * 70.0, share * 0.3); vec2 small = personSpot(vOwn * 135.0 + 3.7, share * 0.42);
  float halo = max(1.0 - smoothstep(0.5, 2.1, big.x), 0.6 * (1.0 - smoothstep(0.4, 1.8, small.x)));
  float core = max(1.0 - smoothstep(0.45, 1.0, big.x), 0.8 * (1.0 - smoothstep(0.4, 1.0, small.x)));
  float tip = (1.0 - smoothstep(0.18, 0.4, big.x)) * step(0.7, big.y);
  lit = mix(lit, lit * vec3(1.02, 0.60, 0.56), halo * 0.85 + share * 0.22);
  lit = mix(lit, vec3(0.46, 0.085, 0.07), core * 0.62);
  lit = mix(lit, vec3(0.80, 0.66, 0.42), tip * 0.8);
  raised = core * 0.0007 + tip * 0.0003; wet = core;
}
diffuseColor.rgb = mix(lit, mix(vec3(0.022, 0.030, 0.052), vec3(0.05, 0.064, 0.1), 0.25) * weave, cloth) * mix(vec3(0.40, 0.22, 0.18), vec3(1.0), smoothstep(0.1, 1.0, vColor.r));
diffuseColor.a = 1.0;`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (raised > 0.0) normal = personBump(-vViewPosition, normal, raised);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.42, wet * 0.5), 0.92, cloth);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor *= 1.0 - cloth; material.clearcoat *= 1.0 - cloth;'),
    });
  };
  material.customProgramCacheKey = () => (
    maps ? 'atlas-person-skin-maps' : 'atlas-person-skin'
  );
  return material;
}

/** Hair that recedes at the forehead and thins at the crown, strand by strand. */
function hairMaterial(photo: THREE.Texture, look: LookUniforms): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    map: photo,
    color: '#ffffff',
    roughness: 0.72,
    alphaTest: 0.3,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look);
    Object.assign(shader, {
      vertexShader: shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vHigh;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = position.y * 2.0;'),
      fragmentShader: shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vHigh; uniform float uFront; uniform float uTop; uniform float uSpots;${cells}`)
        .replace('#include <color_fragment>', `
float strand = personFine(vMapUv * vec2(620.0, 7.0)) * 0.6 + personFine(vMapUv * vec2(240.0, 4.0) + 7.0) * 0.4;
float lost = max(uFront * vColor.g * 1.2, uTop * vColor.b * 0.8);
if (strand < lost) discard;
// Long hair gets shorter while the skin shows its spots, so the ones on the back are seen.
if (uSpots > 0.02 && vHigh < 0.93 + strand * 0.05) discard;`),
    });
  };
  material.customProgramCacheKey = () => 'atlas-person-hair';
  return material;
}

const pieces: Record<string, THREE.MeshPhysicalMaterialParameters> = {
  eyes: { color: '#ffffff', roughness: 0.18, clearcoat: 0.6, alphaTest: 0.4 },
  brow: { roughness: 0.8, transparent: true, depthWrite: false, alphaTest: 0.02 },
  lash: { roughness: 0.8, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide },
};
/** The parts that have no photograph: hair that grows on the skin. */
const grown = ['beard', 'belly'];

const textures = new Map<string, Promise<THREE.Texture>>();
/** Each photograph is read once a visit; every figure shares it. */
const photoOf = (name: string, color = true): Promise<THREE.Texture> => {
  const known = textures.get(name);
  if (known) return known;
  const loading = new THREE.TextureLoader().loadAsync(atlasFile(`${name}.webp`)).then((texture) => (
    Object.assign(texture, {
      colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace,
      flipY: false,
      anisotropy: 8,
    })));
  textures.set(name, loading);
  loading.catch(() => textures.delete(name));
  return loading;
};

/** Dresses the loaded person with its photographs, and gives the materials to dispose. */
export async function dressPerson(
  person: THREE.Group,
  start: string,
  look: LookUniforms,
): Promise<THREE.Material[]> {
  const meshes: THREE.Mesh[] = [];
  person.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
  return Promise.all(meshes.map(async (mesh) => {
    const { tone } = mesh.userData as { tone: string };
    let material: THREE.Material;
    if (grown.includes(tone)) {
      material = new THREE.MeshStandardMaterial({ color: '#2b1b13', roughness: 0.95, side: THREE.DoubleSide });
      Object.assign(mesh, { visible: false });
    } else {
      const photo = await photoOf(`${start}-${tone}`);
      if (tone === 'skin' && start === 'person') {
        const [normal, rough] = await Promise.all([
          photoOf('person-skin-normal', false),
          photoOf('person-skin-rough', false),
        ]);
        material = skinMaterial(photo, look, { normal, rough });
      } else if (tone === 'skin') material = skinMaterial(photo, look);
      else if (tone === 'hair') material = hairMaterial(photo, look);
      else material = new THREE.MeshPhysicalMaterial({ map: photo, ...pieces[tone] });
    }
    Object.assign(mesh, {
      material, castShadow: ['skin', 'hair'].includes(tone), receiveShadow: true, raycast: () => {},
    });
    return material;
  }));
}

/** Shows the hair that grows on the skin, or puts it away. */
export const growHair = (person: THREE.Group, there: boolean): void => {
  person.traverse((object) => {
    if (grown.includes(object.userData.tone as string)) Object.assign(object, { visible: there });
  });
};

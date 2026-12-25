import * as THREE from 'three';
import { atlasFile } from '../../../atlas-files';

/** An opening in the skin over one place of the body, in the units of the scene. */
export type Opening = { at: THREE.Vector3; reach: number };

const WAIST = 0.24;
const HEM = -0.4;

/** What the shaders of the skin and of the organs share, so that both follow one edge. */
export const openingUniforms = () => ({
  uAt: { value: new THREE.Vector3() }, uReach: { value: 0 },
});
export type OpeningUniforms = ReturnType<typeof openingUniforms>;

/** How far a point is from the edge of the opening; the edge waves, as a cut in tissue does. */
export const openingEdge = `
uniform vec3 uAt; uniform float uReach;
float openingEdge(vec3 own) {
  vec2 way = own.xy - uAt.xy;
  float turn = atan(way.y, way.x);
  float wave = sin(turn * 5.0) * 0.016 + sin(turn * 9.0 + 1.7) * 0.010 + sin(turn * 17.0) * 0.005;
  return length(way) - uReach * (1.0 + wave * 2.0);
}`;

/** Skin with its shorts: the photograph, the pores, the cut edge, and the dark inside. */
function skinMaterial(photo: THREE.Texture, opening: OpeningUniforms): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    map: photo, bumpMap: photo, bumpScale: 1.4, vertexColors: true, side: THREE.DoubleSide,
    roughness: 0.52, sheen: 0.35, sheenColor: new THREE.Color('#ff9f84'), sheenRoughness: 0.45,
    clearcoat: 0.12, clearcoatRoughness: 0.5,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, opening);
    Object.assign(shader, {
      vertexShader: shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOwn; varying vec3 vEye; varying float vAhead;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position * 2.0; vAhead = normal.z;\nvEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz * 2.0;'),
      fragmentShader: shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vOwn; varying vec3 vEye; varying float vAhead;${openingEdge}`)
        .replace('#include <color_fragment>', `
float edge = uReach > 0.001 && vAhead > 0.12 && vOwn.z > uAt.z - max(0.06, uReach * 0.8) ? openingEdge(vOwn) : 1.0;
if (edge < 0.0) discard;
float cloth = step(0.5, vColor.a) * step(vOwn.y, ${WAIST}) * step(${HEM}, vOwn.y);
float band = cloth * step(${WAIST - 0.045}, vOwn.y);
float hem = cloth * step(vOwn.y, ${HEM + 0.018});
float weave = 0.9 + 0.1 * sin(vOwn.x * 900.0) * sin(vOwn.y * 900.0);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.022, 0.030, 0.052), vec3(0.050, 0.064, 0.100), max(band, hem)) * weave, cloth);
// Red light goes deeper into skin than blue, so its folds turn warm and not gray.
vec3 lit = pow(diffuseColor.rgb, vec3(1.28, 1.36, 1.42)) * vec3(0.86, 0.80, 0.77);
diffuseColor.rgb = mix(lit, diffuseColor.rgb, cloth) * mix(vec3(0.40, 0.22, 0.18), vec3(1.0), smoothstep(0.1, 1.0, vColor.r));
float cut = 1.0 - smoothstep(0.0, 0.016, edge);
vec3 fat = mix(vec3(0.42, 0.05, 0.04), vec3(0.86, 0.62, 0.30), smoothstep(0.004, 0.010, edge));
diffuseColor.rgb = mix(diffuseColor.rgb, fat, cut);
// What the eye meets behind the plane of the opening is the inside of the body.
vec3 ray = vOwn - vEye;
float met = (uAt.z - uReach * 0.35 - vEye.z) / ray.z;
bool within = uReach > 0.001 && met > 0.0 && met < 0.97 && openingEdge(vEye + ray * met) < 0.0;
if (!gl_FrontFacing || within) diffuseColor.rgb = vec3(0.115, 0.018, 0.018);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.92, cloth), 0.3, cut);'),
    });
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor *= 1.0 - cloth; material.clearcoat *= 1.0 - cloth;');
  };
  material.customProgramCacheKey = () => 'atlas-person';
  return material;
}

const pieces: Record<string, THREE.MeshPhysicalMaterialParameters> = {
  eyes: { color: '#c9cdbd', roughness: 0.12, clearcoat: 1, alphaTest: 0.4 },
  brow: { roughness: 0.8, transparent: true, depthWrite: false, alphaTest: 0.02 },
  lash: { roughness: 0.8, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide },
  hair: { color: '#8a7361', roughness: 0.6, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide },
};

const textures = new Map<string, Promise<THREE.Texture>>();
/** Each photograph is read once a visit; every figure shares it. */
const photoOf = (tone: string): Promise<THREE.Texture> => {
  const known = textures.get(tone);
  if (known) return known;
  const loading = new THREE.TextureLoader().loadAsync(atlasFile(`person-${tone}.webp`)).then((texture) => (
    Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, flipY: false, anisotropy: 8 })));
  textures.set(tone, loading);
  loading.catch(() => textures.delete(tone));
  return loading;
};

/** Dresses the loaded person with its photographs, and gives the materials to dispose. */
export async function dressPerson(
  person: THREE.Group,
  opening: OpeningUniforms,
): Promise<THREE.Material[]> {
  const meshes: THREE.Mesh[] = [];
  person.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
  return Promise.all(meshes.map(async (mesh) => {
    const { tone } = mesh.userData as { tone: string };
    const photo = await photoOf(tone);
    const material = tone === 'skin' ? skinMaterial(photo, opening)
      : new THREE.MeshPhysicalMaterial({ map: photo, ...pieces[tone] });
    Object.assign(mesh, {
      material, castShadow: ['skin', 'hair'].includes(tone), receiveShadow: true, raycast: () => {},
    });
    return material;
  }));
}

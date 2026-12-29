import * as THREE from 'three';
import { spots } from '../../../plate-layout';
import { part, solid } from './figures';

/** The pieces of one food, for its size. */
export type Build = (size: number) => THREE.Object3D[];
export type Scatter = {
  count: number;
  reach: number;
  tones: readonly string[];
  /** How high the pieces in the middle stand. */
  heap?: number;
  lift?: number;
  /** How far a piece leans, in radians. */
  lean?: number;
  grow?: number;
};

type Texture = {
  /** How far the surface rises and sinks. */
  rough?: number;
  /** How much of it the pan browned, from 0 to 1. */
  sear?: number;
  /** How small the grain is. */
  grain?: number;
  /** Lines across the top: the bars of a grill, or the fat between the flakes of a fish. */
  lines?: { color: string; every: number; wide: number; strength: number };
};

const noise = /* glsl */`
varying vec3 vFood;
uniform float uRough;
uniform float uSear;
uniform float uGrain;
uniform vec3 uLineColor;
uniform vec3 uLine;
varying float vFoodUp;
float foodHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float foodNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(foodHash(i), foodHash(i + vec3(1, 0, 0)), f.x), mix(foodHash(i + vec3(0, 1, 0)), foodHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(foodHash(i + vec3(0, 0, 1)), foodHash(i + vec3(1, 0, 1)), f.x), mix(foodHash(i + vec3(0, 1, 1)), foodHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}
`;

/**
 * Gives a material the surface of cooked food: a grain, uneven color, and the brown of the pan. It
 * is computed from the place of each point, so a shape needs no picture and no texture map.
 */
function cooked(
  material: THREE.MeshPhysicalMaterial,
  {
    rough = 0.012, sear = 0, grain = 9, lines,
  }: Texture,
) {
  Object.assign(material, {
    onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, {
        uRough: { value: rough }, uSear: { value: sear }, uGrain: { value: grain },
        uLineColor: { value: new THREE.Color(lines?.color ?? '#000') },
        uLine: { value: new THREE.Vector3(lines?.every ?? 1, lines?.wide ?? 0, lines?.strength ?? 0) },
      });
      Object.assign(shader, {
        vertexShader: `varying vec3 vFood;\nvarying float vFoodUp;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vFood = position;
          vFoodUp = normal.y;
          #ifdef USE_INSTANCING
            vFood = (instanceMatrix * vec4(position, 1.0)).xyz;
          #endif
        `),
        fragmentShader: `${noise}${shader.fragmentShader}`
          .replace('#include <color_fragment>', `
            #include <color_fragment>
            float foodWide = foodNoise(vFood * uGrain * 0.42);
            float foodFine = foodNoise(vFood * uGrain * 1.7) * 0.6 + foodNoise(vFood * uGrain * 4.3) * 0.4;
            diffuseColor.rgb *= 0.86 + 0.2 * foodWide + 0.12 * foodFine;
            float foodBrown = uSear * smoothstep(0.38, 0.8, foodWide * 0.65 + foodFine * 0.45);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.27, 0.18), foodBrown);
            float foodAcross = vFood.x * 0.9 + vFood.z * 0.42 + (foodFine - 0.5) * 0.035;
            float foodLine = abs(fract(foodAcross / uLine.x) - 0.5) * uLine.x;
            float foodMark = (1.0 - smoothstep(uLine.y * 0.45, uLine.y, foodLine)) * smoothstep(0.25, 0.75, vFoodUp);
            diffuseColor.rgb = mix(diffuseColor.rgb, uLineColor, foodMark * uLine.z * (0.7 + 0.3 * foodWide));
          `)
          .replace('#include <roughnessmap_fragment>', `
            #include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + (foodFine - 0.5) * 0.3, 0.08, 1.0);
          `)
          .replace('#include <normal_fragment_maps>', `
            #include <normal_fragment_maps>
            {
              float rise = uRough * (foodFine + foodWide * 0.6);
              vec3 sx = dFdx(-vViewPosition);
              vec3 sy = dFdy(-vViewPosition);
              vec3 r1 = cross(sy, normal);
              vec3 r2 = cross(normal, sx);
              float det = dot(sx, r1);
              vec3 slope = sign(det) * (dFdx(rise) * r1 + dFdy(rise) * r2);
              normal = normalize(abs(det) * normal - slope);
            }
          `),
      });
    },
    customProgramCacheKey: () => 'cooked-food',
  });
  return material;
}

/** A dry surface, as bread or a vegetable. */
export const matte = (
  color: string,
  extra: THREE.MeshPhysicalMaterialParameters = {},
  texture: Texture = {},
) => cooked(solid(color, {
  roughness: 0.66, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.5, ...extra,
}), texture);

/** A moist surface, with the shine of its juice or of oil. */
export const wet = (color: string, texture: Texture = {}) => cooked(solid(color, {
  roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.28,
}), texture);

/** Meat from the pan: moist, with brown patches. */
export const seared = (color: string, sear = 0.75) => wet(color, { rough: 0.03, sear, grain: 8 });

/** Meat from the grill: seared, with the bars of the grill across it. */
export const grilled = (color: string, bar: string, sear = 0.6) => wet(color, {
  rough: 0.035,
  sear,
  grain: 8,
  lines: {
    color: bar, every: 0.3, wide: 0.05, strength: 0.88,
  },
});

/** A soft body: a sphere whose every point moves to where the food has it. */
export function sculpt(
  move: (x: number, y: number, z: number) => [number, number, number],
  detail = 64,
): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7));
  const place = geometry.getAttribute('position');
  Array.from({ length: place.count }, (_, index) => index).forEach((index) => {
    place.setXYZ(index, ...move(place.getX(index), place.getY(index), place.getZ(index)));
  });
  geometry.computeVertexNormals();
  return geometry;
}

/** A liquid has no grain. */
export const liquid = (color: string) => solid(color, {
  roughness: 0.25, metalness: 0, clearcoat: 0.6,
});

/** Many equal pieces in one draw call, heaped in the middle. */
export function scatter(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  size: number,
  {
    count, reach, tones, heap = 0, lift = 0, lean = 0.5, grow = 1,
  }: Scatter,
): THREE.InstancedMesh {
  const places = spots(count * size * size, reach * size);
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  const holder = new THREE.Object3D();
  const color = new THREE.Color();
  places.forEach(({
    x, z, turn, tone, out,
  }, index) => {
    holder.position.set(x, lift + heap * size * (1 - out * out) + (tone % 3) * 0.012, z);
    holder.rotation.set(Math.sin(turn * 3) * lean, turn, Math.cos(turn * 5) * lean);
    holder.scale.setScalar(grow * (0.9 + tone * 0.05));
    holder.updateMatrix();
    mesh.setMatrixAt(index, holder.matrix);
    mesh.setColorAt(index, color.set(tones[tone % tones.length]!));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

export type Point = [number, number, number];

/** 1 at the middle, and close to 0 one width away. */
export const bump = (value: number, width: number) => Math.exp(-((value / width) ** 2));

export const tube = (points: Point[], radius: number, material: THREE.Material) => part(
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point))),
    40,
    radius,
    10,
  ),
  material,
);

export const whole = (size: number, turn: number, ...pieces: THREE.Object3D[]) => {
  const group = new THREE.Group();
  group.add(...pieces);
  group.scale.setScalar(size);
  group.rotation.y = turn;
  return group;
};

/** Many small pieces, each turned its own way. */
export const several = (count: number, reach: number, draw: () => THREE.Object3D): Build => (size) => (
  spots(count * size * size, reach * size).map(({ x, z, turn }) => {
    const one = draw();
    one.position.set(x, 0, z);
    one.rotation.y = turn;
    return one;
  })
);

/** A body along a path, as a tentacle or a leg: its thickness changes from one end to the other. */
export function sweep(
  path: (along: number) => Point,
  thick: (along: number) => number,
  [segments, sides] = [60, 14],
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, segments, sides);
  const place = geometry.getAttribute('position');
  const up = new THREE.Vector3(0, 1, 0);
  const at = (along: number) => new THREE.Vector3(...path(Math.min(1, Math.max(0, along))));
  Array.from({ length: place.count }, (_, index) => index).forEach((index) => {
    const along = place.getX(index) + 0.5;
    const angle = -(place.getY(index) + 0.5) * Math.PI * 2;
    const ahead = at(along + 0.002).sub(at(along - 0.002)).normalize();
    const side = new THREE.Vector3().crossVectors(up, ahead).normalize();
    const over = new THREE.Vector3().crossVectors(ahead, side);
    const radius = thick(along);
    const point = at(along)
      .addScaledVector(side, Math.cos(angle) * radius)
      .addScaledVector(over, Math.sin(angle) * radius);
    place.setXYZ(index, point.x, point.y, point.z);
  });
  geometry.computeVertexNormals();
  return geometry;
}

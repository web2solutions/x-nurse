import * as THREE from 'three';

/** Preserve the supplied photographic landmarks while reducing baked surface noise. */
export class HeadSurfaceRefinement {
  constructor(model, irisTexture) {
    this.irisTexture = irisTexture;
    model.traverse(node => {
      if (!node.isSkinnedMesh || node.material.name !== 'HumanHead') return;
      const material = node.material, previous = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.normalScale.setScalar(.20);
      material.onBeforeCompile = shader => {
        previous.call(material, shader);
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          vec2 eyeProtection=vec2((abs(vHeadCanonical.x)-.0182)/.011,(vHeadCanonical.y-.865)/.010);
          float keepEyes=1.0-smoothstep(.65,1.15,dot(eyeProtection,eyeProtection));
          vec2 mouthProtection=vec2(vHeadCanonical.x/.023,(vHeadCanonical.y-.828)/.007);
          float keepMouth=1.0-smoothstep(.65,1.15,dot(mouthProtection,mouthProtection));
          float skinRefine=(1.0-max(keepEyes,keepMouth))*smoothstep(.806,.819,vHeadCanonical.y);
          vec3 fineHead=texture2D(map,vMapUv).rgb;
          vec3 softHead=texture2D(map,vMapUv,3.0).rgb;
          vec3 naturalHead=softHead+(fineHead-softHead)*.40;
          diffuseColor.rgb=mix(diffuseColor.rgb,naturalHead,skinRefine*.75);
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
          float rearEar=smoothstep(.043,.049,abs(vHeadCanonical.x))*(1.0-smoothstep(-.003,.010,vHeadCanonical.z))*smoothstep(.832,.843,vHeadCanonical.y)*(1.0-smoothstep(.871,.882,vHeadCanonical.y));
          float earGrain=sin(dot(vHeadCanonical,vec3(1873.0,3181.0,2749.0)))*sin(dot(vHeadCanonical,vec3(3271.0,1213.0,4319.0)));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.335,.139,.082)*(1.0+earGrain*.018),rearEar);
          #include <alphamap_fragment>
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
          vec3 rearEarNormal=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));
          normal=normalize(mix(normal,rearEarNormal,rearEar));
          roughnessFactor=mix(roughnessFactor,.70,rearEar);
          #include <lights_physical_fragment>
        `);
      };
      material.customProgramCacheKey = () => key + '-photographic-frequency-refinement-v2';
      material.needsUpdate = true;
      this.installCorneas(node);
    });
  }

  installCorneas(skin) {
    const headIndex = skin.skeleton.bones.findIndex(bone => bone.name.replace(/^mixamorig[:_]?/i, '') === 'Head');
    if (headIndex < 0) throw new Error('The original head articulation is missing.');
    const head = skin.skeleton.bones[headIndex];
    const toHead = skin.skeleton.boneInverses[headIndex].clone().multiply(skin.bindMatrix);
    const surface = new THREE.Mesh(skin.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    surface.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), direction = new THREE.Vector3(0, 0, -1);
    const sample = (x, y) => {
      ray.set(new THREE.Vector3(x, y, .18), direction);
      const hit = ray.intersectObject(surface, false)[0];
      if (!hit) throw new Error('Corneal fitting left the actual supplied eye surface.');
      return hit;
    };
    for (const sign of [-1, 1]) {
      const positions = [], uvs = [], indices = [], segments = 32, rings = 6;
      for (let ring = 0; ring <= rings; ring += 1) for (let column = 0; column <= segments; column += 1) {
        const radius = ring / rings, angle = column / segments * Math.PI * 2;
        const hit = sample(sign * .0194 + Math.cos(angle) * radius * .00255, .8643 + Math.sin(angle) * radius * .00235),point=hit.point.clone();
        uvs.push(.708 + Math.cos(angle) * radius * .114, .702 + Math.sin(angle) * radius * .114);
        point.z += .00003 + .00025 * (1 - radius * radius);
        positions.push(...point.applyMatrix4(toHead).toArray());
      }
      for (let ring = 0; ring < rings; ring += 1) for (let column = 0; column < segments; column += 1) {
        const a = ring * (segments + 1) + column, b = a + segments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setIndex(indices); geometry.computeVertexNormals();
      const material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map:this.irisTexture, roughness: .34, metalness: 0, clearcoat: .18, clearcoatRoughness: .14, envMapIntensity: .22, specularIntensity: .28 });
      material.onBeforeCompile = shader => {
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          float irisLuminance=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.88,.78)*irisLuminance*1.35,.45);
        `);
      };
      material.customProgramCacheKey=()=> 'photographic-cc0-iris-native-curved-surface-v1';
      const lens = new THREE.Mesh(geometry, material);
      lens.name = sign < 0 ? 'NativeRightCornealSurface' : 'NativeLeftCornealSurface';
      lens.renderOrder = 1; head.add(lens);
    }
    surface.material.dispose();
  }
}

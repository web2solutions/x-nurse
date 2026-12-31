import * as THREE from 'three';
import { SKIN_CALIBRATION } from './skin-calibration.mjs';

/** Match local pigment across the measured forearm join, retaining photographic fine detail. */
export function harmonizeHands(model, fat) {
  let seam = 0;
  model.traverse(node => {
    if (!node.isSkinnedMesh || node.material.name !== 'HumanSkin') return;
    const position = node.geometry.attributes.position;
    for (const index of node.geometry.index.array) seam = Math.max(seam, Math.abs(position.getX(index)));
  });
  if (seam < .15 || seam > .50) throw new Error('The actual forearm seam could not be calibrated.');
  model.userData.handSurfaceSeam = seam;
  model.traverse(node => {
    if (!node.isMesh || !['HumanSkin', 'HandSkin'].includes(node.material.name)) return;
    const hand = node.material.name === 'HandSkin', material = node.material;
    const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
    if (hand) {
      material.color.setRGB(...SKIN_CALIBRATION.handTone);
      material.normalScale.setScalar(.48);
      material.roughness = .72;
      material.roughnessMap = null;
      material.clearcoat = 0;
      material.specularIntensity = .30;
    }
    material.onBeforeCompile = shader => {
      previous.call(material, shader);
      shader.uniforms.uWristFat = fat;
      shader.uniforms.uWristSeam = { value: seam };
      shader.uniforms.uWristTone = { value: new THREE.Vector3(...SKIN_CALIBRATION.forearm) };
      shader.uniforms.uWristEven = { value: new THREE.Vector3(...SKIN_CALIBRATION.body) };
      shader.uniforms.uWristDetail = { value: model.userData.actorTexture ?? material.map };
      shader.vertexShader = 'varying vec3 vWristPoint;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWristPoint=position;');
      shader.fragmentShader = 'uniform sampler2D uWristDetail;uniform float uWristFat;uniform float uWristSeam;uniform vec3 uWristTone;uniform vec3 uWristEven;varying vec3 vWristPoint;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
        float wristBlend=${hand ? '1.0-smoothstep(uWristSeam+.064,uWristSeam+.106,abs(vWristPoint.x))' : 'smoothstep(uWristSeam-.054,uWristSeam,abs(vWristPoint.x))'};
        vec3 wristSkin=mix(uWristTone,uWristEven,smoothstep(.12,.35,uWristFat));
        vec3 wristLow=texture2D(map,vMapUv,6.5).rgb*diffuse;
        vec3 wristFine=clamp(diffuseColor.rgb/max(wristLow,vec3(.025)),vec3(.78),vec3(1.24));
        float wristGrain=sin(dot(vWristPoint,vec3(1373.0,6283.0,2939.0)))*sin(dot(vWristPoint,vec3(5987.0,2213.0,3733.0)));
        vec2 wristDetailUv=vec2(.42,.22)+fract(vec2(vWristPoint.x*280.0+vWristPoint.z*104.0,vWristPoint.z*328.0+vWristPoint.y*88.0))*.06;
        wristDetailUv.y=1.0-wristDetailUv.y;
        vec3 wristDetail=texture2D(uWristDetail,wristDetailUv).rgb;
        vec3 wristDetailLow=texture2D(uWristDetail,wristDetailUv,4.0).rgb;
        vec3 wristPores=mix(vec3(1.0),clamp(wristDetail/max(wristDetailLow,vec3(.025)),vec3(.96),vec3(1.04)),.40);
        float wristSeamDistance=abs(abs(vWristPoint.x)-uWristSeam);
        vec3 wristPigment=wristSkin*mix(vec3(1.0),wristFine,.10*smoothstep(0.0,.012,wristSeamDistance))*wristPores*(1.0+wristGrain*.006);
        diffuseColor.rgb=mix(diffuseColor.rgb,wristPigment,wristBlend);
        #include <alphamap_fragment>
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', 'normal=normalize(mix(normal,nonPerturbedNormal,wristBlend*mix(1.0,.65,smoothstep(0.0,.012,wristSeamDistance))));\n#include <clearcoat_normal_fragment_begin>');
      shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.68,wristBlend);');
      const occlusion = THREE.ShaderChunk.aomap_fragment.replace(/(float ambientOcclusion\s*=\s*[^;]+;)/, '$1\n ambientOcclusion=mix(ambientOcclusion,1.0,wristBlend);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', occlusion);
    };
    material.customProgramCacheKey = () => key + '-photographic-wrist-continuity-v2';
    material.needsUpdate = true;
  });
}

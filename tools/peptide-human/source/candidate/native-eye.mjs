import * as THREE from 'three';
/** Improve the native eye surface using the UV-identical Meshy eye texture. */
export function improveNativeEyes(model){
  let unified=false;model.traverse(node=>{if(node.isMesh&&node.material.name==='HumanHead')unified=true;});
  model.traverse(node=>{
    if(!node.isMesh||!['HumanSkin','HumanHead'].includes(node.material.name))return;
    if(unified&&node.material.name==='HumanSkin')return;
    const material=node.material,previous=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.onBeforeCompile=shader=>{
      previous(shader);shader.uniforms.uNativeEye={value:material.map};
      shader.vertexShader='varying vec3 vEyePoint;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vEyePoint=position;');
      shader.fragmentShader='uniform sampler2D uNativeEye;varying vec3 vEyePoint;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphamap_fragment>',`
        vec2 eyeCoordinate=vec2((abs(vEyePoint.x)-.0182)/.0070,(vEyePoint.y-.8627)/.0035);
        float nativeEyeMask=(1.0-smoothstep(.72,1.05,dot(eyeCoordinate,eyeCoordinate)))*smoothstep(.034,.040,vEyePoint.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,pow(texture2D(uNativeEye,vMapUv).rgb,vec3(1.12)),nativeEyeMask);
        #include <alphamap_fragment>`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>','roughnessFactor=mix(roughnessFactor,.28,nativeEyeMask);\n#include <lights_physical_fragment>');
      shader.fragmentShader=shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>','normal=normalize(mix(normal,nonPerturbedNormal,nativeEyeMask));\n#include <clearcoat_normal_fragment_begin>');
    };material.customProgramCacheKey=()=> key+'-native-eye-texture-v1';material.needsUpdate=true;
  });
}

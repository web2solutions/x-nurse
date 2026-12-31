import * as THREE from 'three';
import{SKIN_CALIBRATION}from'./skin-calibration.mjs';

/** Reuse the two original, UV-identical texture passes without another paid job. */
export function blendSkinTextures(model,bodyMaterial){
  model.traverse(node=>{
    if(!node.isMesh||node.material.name!=='HumanSkin')return;
    const material=node.material,previous=material.onBeforeCompile;
    material.onBeforeCompile=shader=>{
      previous(shader);
      shader.uniforms.uBodyColor={value:material.map};
      shader.uniforms.uBodyNormal={value:bodyMaterial.normalMap};
      shader.uniforms.uBodyRoughness={value:bodyMaterial.roughnessMap};
      shader.vertexShader='varying float vFaceTextureBlend;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vFaceTextureBlend=smoothstep(0.790,0.835,position.y);');
      shader.fragmentShader='varying float vFaceTextureBlend;\n'+shader.fragmentShader;
      for(const [chunk,sampler,uniform,fn] of [
        ['map','map','uBodyColor','skinColorSample'],
        ['normalmap','normalMap','uBodyNormal','skinNormalSample'],
        ['roughnessmap','roughnessMap','uBodyRoughness','skinRoughnessSample']
      ]){
        const fragment=chunk==='normalmap'?'normal_fragment_maps':chunk+'_fragment';
        shader.fragmentShader=shader.fragmentShader.replace('#include <'+fragment+'>',THREE.ShaderChunk[fragment]);
        const matcher=new RegExp('texture2D\\(\\s*'+sampler+'\\s*,','g');
        shader.fragmentShader=shader.fragmentShader.replace(matcher,fn+'(');
        const tag='#include <'+chunk+'_pars_fragment>';
        shader.fragmentShader=shader.fragmentShader.replace(tag,tag+'\n uniform sampler2D '+uniform+';\n vec4 '+fn+'(vec2 uv){return mix(texture2D('+uniform+',uv),texture2D('+sampler+',uv),vFaceTextureBlend);}\n vec4 '+fn+'(vec2 uv,float bias){return mix(texture2D('+uniform+',uv,bias),texture2D('+sampler+',uv,bias),vFaceTextureBlend);}\n');
      }
    };
    material.customProgramCacheKey=()=> 'skin-native8k-face4k-body-v1';material.needsUpdate=true;
  });
}

/** Suppress baked muscle shadows as the subcutaneous layer thickens. */
export function installSoftBodySurface(material,fat){
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    previous(shader);shader.uniforms.uCompositionFat=fat;shader.uniforms.uNativeSkinTone={value:new THREE.Vector3(...SKIN_CALIBRATION.body)};
    shader.vertexShader='attribute float _soft_gain;varying float vSoftGain;varying vec3 vCompositionPoint;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vCompositionPoint=position;vSoftGain=_soft_gain;');
    shader.fragmentShader='uniform float uCompositionFat;uniform vec3 uNativeSkinTone;varying float vSoftGain; varying vec3 vCompositionPoint;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float tissueSoftness=smoothstep(0.12,0.35,uCompositionFat);
      float lowerBody=(1.0-smoothstep(0.775,0.830,vCompositionPoint.y));
      float clothSurface=smoothstep(.33,.36,vCompositionPoint.y)*(1.0-smoothstep(.52,.55,vCompositionPoint.y));
      float skinSurface=lowerBody*(1.0-clothSurface);
      float nipple=exp(-pow((abs(vCompositionPoint.x)-0.063)/0.009,2.0)-pow((vCompositionPoint.y-0.676)/0.009,2.0))*smoothstep(0.02,0.045,vCompositionPoint.z);
      vec3 bodyLow=texture2D(map,vMapUv,5.5).rgb*diffuse;
      vec3 bodyFine=texture2D(map,vMapUv).rgb*diffuse-texture2D(map,vMapUv,2.5).rgb*diffuse;
      vec3 softPigment=mix(bodyLow,uNativeSkinTone,.55)+bodyFine*.65;
      diffuseColor.rgb=mix(diffuseColor.rgb,softPigment,tissueSoftness*skinSurface*(1.0-nipple)*.95);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.68,tissueSoftness*skinSurface*(1.0-nipple));');
    const normalChunk=THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',`
      float softLayer=smoothstep(0.12,0.35,uCompositionFat)*(1.0-smoothstep(0.775,0.830,vCompositionPoint.y))*(1.0-clothSurface);
      mapN.xy*=normalScale*mix(1.0,0.48,softLayer);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',normalChunk);
  };
  material.customProgramCacheKey=()=> 'soft-tissue-surface-v2';material.needsUpdate=true;
}

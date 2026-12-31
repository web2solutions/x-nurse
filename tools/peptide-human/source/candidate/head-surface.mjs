import * as THREE from'three';import{HEAD_TONE}from'./head-calibration.mjs';import{SKIN_CALIBRATION}from'./skin-calibration.mjs';
import {SCALP_PIGMENT_GLSL} from './scalp-pigment.mjs';
import {installUnifiedHeadSurface} from './unified-head-surface.mjs';
export function harmonizeHead(model,fat){
 installUnifiedHeadSurface(model);
 let native;model.traverse(node=>{if(node.isMesh&&node.material.name==='HumanSkin')native=node.material.map;});
 model.traverse(node=>{
  if(!node.isMesh||node.material.name!=='HeadSkin'||!node.geometry.hasAttribute('_scalp_edge'))return;
  const material=node.material,previous=material.onBeforeCompile;
  material.map=null;material.normalMap=null;material.roughnessMap=null;material.roughness=.68;
  const faceProjection=node.geometry.hasAttribute('_face_uv');
  material.onBeforeCompile=shader=>{previous(shader);shader.uniforms.uConnectedHeadTone={value:new THREE.Vector3(...HEAD_TONE)};shader.uniforms.uNativeForehead={value:native};
   if(faceProjection){shader.vertexShader='attribute vec2 _face_uv;attribute float _face_blend;varying vec2 vNativeForeheadUv;varying float vNativeForeheadBlend;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vNativeForeheadUv=_face_uv;vNativeForeheadBlend=_face_blend;');shader.fragmentShader='uniform sampler2D uNativeForehead;varying vec2 vNativeForeheadUv;varying float vNativeForeheadBlend;\n'+shader.fragmentShader;}
   shader.vertexShader='attribute vec3 _scalp_edge;attribute float _scalp_blend;varying vec3 vScalpEdge;varying float vScalpBlend;varying vec3 vScalpPoint;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vScalpEdge=_scalp_edge;vScalpBlend=_scalp_blend;vScalpPoint=position;');
   shader.fragmentShader=SCALP_PIGMENT_GLSL+'\nuniform vec3 uConnectedHeadTone;varying vec3 vScalpEdge;varying float vScalpBlend;varying vec3 vScalpPoint;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    diffuseColor.rgb=scalpPigment(vScalpPoint);
   `);
   shader.fragmentShader=shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>','normal=scalpPoreNormal(nonPerturbedNormal,vScalpPoint,vViewPosition);\n#include <clearcoat_normal_fragment_begin>');
  };material.customProgramCacheKey=()=> 'connected-scalp-pigment-v1';material.needsUpdate=true;
 });
 model.traverse(node=>{if(!node.isMesh||node.material.name!=='HeadSkin'||node.geometry.hasAttribute('_scalp_edge'))return;const material=node.material,previous=material.onBeforeCompile;material.normalScale.setScalar(.075);material.roughnessMap=null;material.roughness=.72;
 material.onBeforeCompile=shader=>{previous(shader);shader.uniforms.uHeadTone={value:new THREE.Vector3(...HEAD_TONE)};shader.uniforms.uNeckSkin={value:native};shader.uniforms.uHeadFat=fat;shader.uniforms.uBodyTone={value:new THREE.Vector3(...SKIN_CALIBRATION.body)};
 shader.vertexShader='attribute vec2 _neck_uv;varying vec2 vNeckUV;varying float vNeckBlend;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vNeckUV=_neck_uv;vNeckBlend=1.0-smoothstep(.790,.814,position.y);');
 shader.fragmentShader='uniform vec3 uHeadTone;uniform sampler2D uNeckSkin;uniform float uHeadFat;uniform vec3 uBodyTone;varying vec2 vNeckUV;varying float vNeckBlend;\n'+shader.fragmentShader;
 shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
 float pigment=smoothstep(.02,.10,diffuseColor.r-diffuseColor.b);diffuseColor.rgb*=mix(vec3(1.0),uHeadTone,pigment);
 vec3 neck=texture2D(uNeckSkin,vNeckUV).rgb;neck=mix(neck,uBodyTone,smoothstep(.12,.35,uHeadFat)*.94);diffuseColor.rgb=mix(diffuseColor.rgb,neck,vNeckBlend);
 `);};material.customProgramCacheKey=()=> 'unified-head-neck-skin-v1';material.needsUpdate=true;});
}

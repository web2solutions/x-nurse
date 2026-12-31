import {SCALP_PIGMENT_GLSL} from './scalp-pigment.mjs';

/** The new atlas is photographic; only pore relief is procedural on the scalp. */
export function installUnifiedHeadSurface(model){
 let present=false;model.traverse(node=>{if(node.isMesh&&node.material.name==='HumanHead')present=true;});
 if(!present)return;
 model.traverse(node=>{
  if(!node.isMesh)return;
  const material=node.material;
  if(material.name==='HumanSkin'){
   const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
   material.onBeforeCompile=shader=>{previous(shader);shader.fragmentShader=shader.fragmentShader.replace('mapN.xy*=normalScale*mix(1.0,0.04,softLayer);','mapN.xy*=normalScale*mix(1.0,0.04,softLayer);\n mapN.xy*=1.0-smoothstep(.785,.790,vCompositionPoint.y)*(1.0-smoothstep(.065,.080,abs(vCompositionPoint.x)));');};
   material.customProgramCacheKey=()=>key+'-continuous-neck-normal';material.needsUpdate=true;return;
  }
  if(material.name!=='HumanHead')return;
  material.normalScale.setScalar(.20);material.roughness=.54;
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=shader=>{
   previous(shader);
   shader.vertexShader='attribute vec3 _neck_color;attribute float _neck_blend;varying vec3 vHeadCanonical;varying vec3 vNeckColor;varying float vNeckBlend;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vHeadCanonical=position;vNeckColor=_neck_color;vNeckBlend=1.0-smoothstep(.789,.816,position.y);');
   shader.fragmentShader=SCALP_PIGMENT_GLSL+'\nvarying vec3 vHeadCanonical;varying vec3 vNeckColor;varying float vNeckBlend;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vNeckColor,vNeckBlend);');
   shader.fragmentShader=shader.fragmentShader.replace('mapN.xy*=normalScale*mix(1.0,0.04,softLayer);','mapN.xy*=normalScale*mix(1.0,0.04,softLayer);\n float normalFace=smoothstep(.034,.046,vHeadCanonical.z)*(1.0-smoothstep(.027,.039,abs(vHeadCanonical.x)));float normalNeck=1.0-smoothstep(.805,.827,vHeadCanonical.y);mapN.xy*=(1.0-smoothstep(.866,.883,vHeadCanonical.y))*(1.0-vNeckBlend)*smoothstep(.793,.798,vHeadCanonical.y)*max(normalFace,normalNeck);');
   shader.fragmentShader=shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>','normal=normalize(mix(normal,scalpPoreNormal(nonPerturbedNormal,vHeadCanonical,vViewPosition),smoothstep(.873,.883,vHeadCanonical.y)));\n#include <clearcoat_normal_fragment_begin>');
   shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n roughnessFactor=mix(mix(.64,.54,smoothstep(.793,.835,vHeadCanonical.y)),.68,smoothstep(.873,.886,vHeadCanonical.y));');
  };
  material.customProgramCacheKey=()=>key+'-unified-native-head-v1';material.needsUpdate=true;
 });
}

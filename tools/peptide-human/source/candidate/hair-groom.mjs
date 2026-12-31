import * as THREE from 'three';
import {ParameterMotion} from './transition-motion.mjs';
import {RootedHairGroom} from './flow-hair.mjs';

export class HairTransition{
  constructor(model,metadata,baldMaterial){
    this.groom=new RootedHairGroom(model,metadata);
    model.traverse(node=>{
      if(!node.isMesh)return;
      const material=node.material,previous=material.onBeforeCompile;
      if(material.name==='HumanHead'){
        material.onBeforeCompile=shader=>{
          previous(shader);
          shader.uniforms.uFollicleGrowth=this.groom.progress;
          shader.uniforms.uFollicleCenter={value:new THREE.Vector3(...metadata.skull.center)};
          shader.uniforms.uFollicleRadii={value:new THREE.Vector3(...metadata.skull.radii)};
          shader.uniforms.uGroomFrontAngle={value:metadata.groomFrontAngle??1.04};
          shader.vertexShader='varying vec3 vFolliclePoint;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vFolliclePoint=position;');
          shader.fragmentShader='uniform float uFollicleGrowth;uniform float uGroomFrontAngle;uniform vec3 uFollicleCenter;uniform vec3 uFollicleRadii;varying vec3 vFolliclePoint;\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            vec3 scalpUnit=normalize((vFolliclePoint-uFollicleCenter)/uFollicleRadii);
            float scalpTheta=acos(clamp(scalpUnit.y,-1.0,1.0)),scalpAzimuth=atan(scalpUnit.x,scalpUnit.z),scalpFront=cos(scalpAzimuth);
            float scalpBoundary=scalpFront>=0.0?uGroomFrontAngle+(1.62-uGroomFrontAngle)*(1.0-scalpFront):1.62-.68*scalpFront;
            scalpBoundary+=.018*sin(scalpAzimuth*13.0)+.012*sin(scalpAzimuth*31.0);
            float hairline=1.0-smoothstep(scalpBoundary-.055,scalpBoundary+.025,scalpTheta);
            float horseshoe=smoothstep(1.10,1.49,scalpTheta)*(1.0-smoothstep(.12,.72,scalpFront));
            float grown=mix(smoothstep(.08,.92,uFollicleGrowth),1.0,horseshoe);
            float follicleVariation=.90+.10*sin(vFolliclePoint.x*2300.0+sin(vFolliclePoint.z*1700.0));
            float edgeFollicles=smoothstep(0.0,.11,scalpBoundary-scalpTheta);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.029,.016,.009)*follicleVariation,hairline*grown*mix(.06,.32,edgeFollicles));
          `);
        };
        const previousKey=material.customProgramCacheKey();
        material.customProgramCacheKey=()=>previousKey+'-root-pigment-v3';material.needsUpdate=true;
      }
      if(material.name==='ScalpSurface'){
        if(material.map)material.color.setRGB(1,1,1);material.transparent=false;material.depthWrite=true;material.normalScale?.setScalar(.16);
        material.onBeforeCompile=shader=>{previous(shader);shader.uniforms.uScalpTone={value:new THREE.Vector3(...(material.map?(metadata.scalpTone??[1,1,1]):[1,1,1]))};shader.fragmentShader='uniform vec3 uScalpTone;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=uScalpTone;');};
        material.customProgramCacheKey=()=> 'native-uv-bald-scalp-v1';material.needsUpdate=true;
      }
      if(material.name!=='HumanSkin'||!baldMaterial||metadata.scalpRebuild)return;
      material.onBeforeCompile=shader=>{
        previous(shader);shader.uniforms.uBaldSkin={value:baldMaterial.map};shader.uniforms.uBaldTone={value:new THREE.Vector3(...(metadata.scalpTone??[1,1,1]))};shader.uniforms.uHairRestore=this.groom.progress;
        shader.vertexShader='varying vec3 vHairSkinPoint;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vHairSkinPoint=position;');
        shader.fragmentShader='uniform sampler2D uBaldSkin;uniform vec3 uBaldTone;uniform float uHairRestore;varying vec3 vHairSkinPoint;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          float bareForehead=smoothstep(.877,.897,vHairSkinPoint.y)*smoothstep(.025,.039,vHairSkinPoint.z)*(1.0-uHairRestore);
          diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(uBaldSkin,vMapUv).rgb*uBaldTone,bareForehead);`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n normal=normalize(mix(normal,nonPerturbedNormal,bareForehead));');
      };
      material.customProgramCacheKey=()=> 'native-uv-hairless-forehead-v1';material.needsUpdate=true;
    });
    const control=document.getElementById('hair-density'),output=document.getElementById('hair-state'),button=document.getElementById('hair-play');
    this.motion=new ParameterMotion([1],.24,[[0,1]]);this.playing=false;this.pausedTarget=null;
    const update=progress=>{
      this.groom.update(progress);
      const label=progress>.98?'Restaurado':progress<.02?'Semi-careca':'Intermediário';
      output.value=label;control.setAttribute('aria-valuetext',label);
      const canvas=document.getElementById('human');canvas.dataset.hairState=label;canvas.dataset.hairProgress=String(progress);canvas.dataset.hairMoving=String(this.motion.moving);
    };
    this.paint=update;this.control=control;this.button=button;update(1);
    control.addEventListener('input',()=>{
      this.playing=false;this.pausedTarget=null;button.textContent='Ver transição capilar';
      this.motion.set([Number(control.value)],matchMedia('(prefers-reduced-motion: reduce)').matches);
      update(this.motion.values[0]);
    });
    button.addEventListener('click',()=>{
      if(this.playing){this.pausedTarget=this.destination;this.motion.pause();this.playing=false;button.textContent='Continuar transição capilar';update(this.motion.values[0]);return;}
      const current=this.motion.values[0],destination=this.pausedTarget??(current>.5?0:1);
      this.destination=destination;this.pausedTarget=null;
      if(matchMedia('(prefers-reduced-motion: reduce)').matches){this.motion.set([destination],true);control.value=String(destination);update(destination);return;}
      this.playing=true;button.textContent='Pausar transição capilar';
      this.motion.travelTo([destination],Math.max(2,8.5*Math.abs(destination-current)));
    });
    document.getElementById('hair-control').hidden=false;
    document.getElementById('human').dataset.hairStrands=String(this.groom.strands);
  }
  tick(delta){
    if(!this.motion.moving&&!this.playing)return;
    const [progress]=this.motion.tick(delta);this.paint(progress);
    if(this.playing)this.control.value=String(progress);
    if(this.playing&&!this.motion.travel&&Math.abs(progress-this.destination)<0.0002){this.motion.set([this.destination],true);this.paint(this.destination);this.control.value=String(this.destination);}
    if(this.playing&&!this.motion.moving){this.playing=false;this.button.textContent='Ver transição capilar';}
  }
}

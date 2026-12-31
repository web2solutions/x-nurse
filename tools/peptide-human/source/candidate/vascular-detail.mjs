import * as THREE from 'three';

/** A subcutaneous vein field remains attached to skin through pose and body morphs. */
export function installVascularDetail(model,athletic){
  let reference;model.traverse(node=>{if(node.isSkinnedMesh&&node.material.name==='HumanSkin')reference=node;});
  if(!reference)return;
  const point=name=>{const index=reference.skeleton.bones.findIndex(bone=>bone.name.replace(/^mixamorig[:_]?/i,'')===name);return new THREE.Vector3().setFromMatrixPosition(reference.skeleton.boneInverses[index].clone().invert());};
  const wrist=point('LeftHand'),elbow=point('LeftForeArm'),mcp=['Index','Middle','Ring','Pinky'].map(name=>point('LeftHand'+name+'1'));
  const segments=[],radii=[];
  const curve=(points,steps,fromRadius,toRadius)=>{
    const path=new THREE.CatmullRomCurve3(points,false,'centripetal'),samples=path.getPoints(steps);
    for(let index=0;index<steps;index++){const a=samples[index],b=samples[index+1];segments.push(new THREE.Vector4(a.x,a.z,b.x,b.z));radii.push(THREE.MathUtils.lerp(fromRadius,toRadius,(index+.5)/steps));}
  };
  const radialWrist=wrist.clone();radialWrist.z+=.014;
  const ulnarWrist=wrist.clone();ulnarWrist.z-=.015;
  const arch=[mcp[0].clone().lerp(mcp[1],.5),mcp[1].clone().lerp(mcp[2],.5),mcp[2].clone().lerp(mcp[3],.5)];arch.forEach(point=>point.x-=.007);
  const radialArch=arch[0].clone();radialArch.z+=.006;
  const ulnarArch=arch[2].clone();ulnarArch.z-=.003;
  const radialMid=radialWrist.clone().lerp(radialArch,.45);radialMid.z+=.003;
  const ulnarMid=ulnarWrist.clone().lerp(ulnarArch,.52);ulnarMid.z-=.0014;
  curve([radialWrist,radialMid,radialArch],5,.00055,.00038);
  curve([ulnarWrist,ulnarMid,ulnarArch],5,.00053,.00036);
  curve([radialArch,...arch,ulnarArch],6,.00042,.00035);
  const centralA=wrist.clone().lerp(arch[1],.28);centralA.z-=.002;
  const centralB=wrist.clone().lerp(arch[1],.70);centralB.z+=.003;
  curve([wrist,centralA,centralB,arch[1]],5,.00049,.00032);
  for(const index of [0,2]){const end=mcp[index].clone().lerp(mcp[index+1],.5);end.x+=.003;curve([arch[index],arch[index].clone().lerp(end,.55),end],2,.00032,.00016);}
  const radialElbow=elbow.clone();radialElbow.z+=.010;
  const radialForearm=radialElbow.clone().lerp(radialWrist,.47);radialForearm.z+=.003;
  const ulnarElbow=elbow.clone();ulnarElbow.z-=.014;
  const ulnarForearm=ulnarElbow.clone().lerp(ulnarWrist,.62);ulnarForearm.z-=.003;
  curve([radialElbow,radialForearm,radialWrist],4,.00072,.00055);
  curve([ulnarElbow,ulnarForearm,ulnarWrist],4,.00060,.00053);
  const count=segments.length;
  model.traverse(node=>{
    if(!node.isMesh||!['HumanSkin','HandSkin'].includes(node.material.name))return;
    const material=node.material,previous=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.onBeforeCompile=shader=>{
      previous(shader);shader.uniforms.uAthletic=athletic;shader.uniforms.uVeinSegments={value:segments};shader.uniforms.uVeinRadii={value:radii};
      shader.vertexShader='varying vec3 vVascularPoint;varying vec3 vVascularSourceNormal;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vVascularPoint=position;vVascularSourceNormal=normal;');
      shader.fragmentShader='uniform float uAthletic;uniform vec4 uVeinSegments['+count+'];uniform float uVeinRadii['+count+'];varying vec3 vVascularPoint;varying vec3 vVascularSourceNormal;\n'+
        'float vesselDistanceSquared(vec2 p,vec2 a,vec2 b){vec2 line=b-a;float t=clamp(dot(p-a,line)/max(.00000001,dot(line,line)),0.0,1.0);vec2 delta=p-a-line*t;return dot(delta,delta);}\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphamap_fragment>',`
        vec3 vascularSource=vec3(abs(vVascularPoint.x),vVascularPoint.y,vVascularPoint.z);
        float vascularMask=0.0,vascularHeight=0.0;
        if(uAthletic>.001&&vascularSource.x>.12&&vascularSource.y>.70){
          if(vascularSource.x>.232){
            float surfaceGate=smoothstep(.08,.62,vVascularSourceNormal.y),minimumVesselDistance=1000.0;
            for(int segment=0;segment<__COUNT__;segment++){
              vec4 ends=uVeinSegments[segment];
              float distance=vesselDistanceSquared(vascularSource.xz,ends.xy,ends.zw),radius=uVeinRadii[segment]*1.65;
              minimumVesselDistance=min(minimumVesselDistance,distance/max(.00000001,radius*radius));
            }
            vascularMask=exp(-minimumVesselDistance*.70)*surfaceGate;
            vascularMask/=1.0+fwidth(sqrt(minimumVesselDistance))*.18;
            vascularHeight=vascularMask*(vascularSource.x>.36?.00026:.00048)*uAthletic;
          }else{
            float u=clamp((vascularSource.x-.122)/.110,0.0,1.0),vesselY=mix(.752,.759,u)+.006+.003*sin(u*3.14159265);
            float distance=abs(vascularSource.y-vesselY),radius=.00135;
            vascularMask=exp(-pow(distance/radius,2.0))*smoothstep(.12,.62,vVascularSourceNormal.z)*smoothstep(.04,.16,u)*(1.0-smoothstep(.86,.98,u));
            vascularHeight=vascularMask*.00048*uAthletic;
          }
        }
        diffuseColor.rgb*=mix(vec3(1.0),vec3(.78,.91,.89),vascularMask*uAthletic*.75);
        #include <alphamap_fragment>`.replace('__COUNT__',String(count)));
      shader.fragmentShader=shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>',`
        vec3 vascularDx=dFdx(-vViewPosition),vascularDy=dFdy(-vViewPosition);
        vec3 vascularR1=cross(vascularDy,normal),vascularR2=cross(normal,vascularDx);
        float vascularDet=dot(vascularDx,vascularR1);
        vec3 vascularGradient=sign(vascularDet)*(dFdx(vascularHeight)*vascularR1+dFdy(vascularHeight)*vascularR2);
        normal=normalize(max(abs(vascularDet),.0000000001)*normal-vascularGradient);
        #include <clearcoat_normal_fragment_begin>`);
    };
    material.customProgramCacheKey=()=>key+'-subcutaneous-vascularity-v3';material.needsUpdate=true;
  });
}

import * as THREE from 'three';
import {SCALP_PROFILE} from './fitted-scalp-profile.mjs';

/** Curved fibers fitted to the native hairstyle rather than a visible solid shell. */
export class RootedHairGroom {
  constructor(model,metadata){
    this.progress={value:1};
    let skin,scalp;
    model.traverse(node=>{
      if(node.isSkinnedMesh&&node.material.name==='HumanSkin')skin=node;
      if(node.isSkinnedMesh&&['HeadSkin','HumanHead'].includes(node.material.name))scalp=node;
      if(node.isMesh&&node.material.name==='RestoredHair')node.visible=false;

    });
    const headIndex=skin?.skeleton.bones.findIndex(bone=>bone.name.replace(/^mixamorig[:_]?/i,'')==='Head');
    if(headIndex===undefined||headIndex<0)throw new Error('O cabelo precisa da articulação real da cabeça.');
    const head=skin.skeleton.bones[headIndex],toHead=skin.skeleton.boneInverses[headIndex].clone().multiply(skin.bindMatrix);
    const center=new THREE.Vector3(...SCALP_PROFILE.center),radii=new THREE.Vector3(...metadata.skull.radii);
    const random=index=>{const n=Math.sin(index*127.1+311.7)*43758.5453;return n-Math.floor(n);};
    const guides=Array.from({length:8},()=>[]),traits=[],rootNormals=[],rootFat=[];
    const scalpPoints=scalp?.geometry.attributes.position,scalpFat=scalp?.geometry.morphAttributes.position?.[scalp.morphTargetDictionary?.FatVolume],cells=new Map(),cellSize=.004;
    const cell=(x,y,z)=>[Math.floor(x/cellSize),Math.floor(y/cellSize),Math.floor(z/cellSize)];
    if(scalpPoints&&scalpFat)for(let i=0;i<scalpPoints.count;i++){const key=cell(scalpPoints.getX(i),scalpPoints.getY(i),scalpPoints.getZ(i)).join(','),list=cells.get(key)??[];list.push(i);cells.set(key,list);}
    const fatAt=root=>{if(!scalpFat)return [0,0,0];const base=cell(root.x,root.y,root.z);let nearest=-1,distance=Infinity;for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)for(const i of cells.get([base[0]+x,base[1]+y,base[2]+z].join(','))??[]){const d=(root.x-scalpPoints.getX(i))**2+(root.y-scalpPoints.getY(i))**2+(root.z-scalpPoints.getZ(i))**2;if(d<distance){distance=d;nearest=i;}}return nearest<0?[0,0,0]:[scalpFat.getX(nearest),scalpFat.getY(nearest),scalpFat.getZ(nearest)];};
    let maximumTheta=0;const skinRadius=direction=>{const theta=Math.acos(THREE.MathUtils.clamp(direction.y,-1,1));maximumTheta=Math.max(maximumTheta,theta);if(theta>SCALP_PROFILE.maxTheta+.000001)throw new Error("Hair guide left the fitted native scalp support: "+theta);const p=SCALP_PROFILE,az=((Math.atan2(direction.x,direction.z)/(Math.PI*2)%1)+1)%1,x=az*p.width,y=THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(direction.y,-1,1))/p.maxTheta*(p.height-1),0,p.height-1),ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,at=(dx,dy)=>p.radius[Math.min(p.height-1,iy+dy)*p.width+(ix+dx)%p.width];return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(0,0),at(1,0),fx),THREE.MathUtils.lerp(at(0,1),at(1,1),fx),fy);};
    const samples=110000;
    for(let index=0;index<samples;index++){
      const azimuth=index*2.399963229728653,front=Math.cos(azimuth),theta=Math.acos(1-(index+.5)/samples*(1-Math.cos(2.65)));
      const frontalAngle=metadata.groomFrontAngle??1.04;
      const boundary=front>=0?frontalAngle+(1.62-frontalAngle)*(1-front):1.62-.68*front;
      if(theta>boundary+(random(index+13)-.5)*.065+.018*Math.sin(azimuth*13)+.012*Math.sin(azimuth*31))continue;
      const unit=new THREE.Vector3(Math.sin(theta)*Math.sin(azimuth),Math.cos(theta),Math.sin(theta)*Math.cos(azimuth));
      const direction=unit.clone().multiply(radii).normalize(),root=direction.clone().multiplyScalar(skinRadius(direction)+.00010).add(center),normal=new THREE.Vector3(unit.x/radii.x,unit.y/radii.y,unit.z/radii.z).normalize();
      const side=THREE.MathUtils.smoothstep(Math.abs(unit.x),.30,.82),rear=THREE.MathUtils.smoothstep(-unit.z,.10,.75);
      const parted=root.x<center.x-.019+.0026*Math.sin(unit.z*9)+.0007*Math.sin(unit.z*53)+.0012*(random(index+171)-.5)?-1:1;
      const flow=new THREE.Vector3(parted,.015,-.82).lerp(new THREE.Vector3(parted*.12,-1,-.4),side).lerp(new THREE.Vector3(parted*.15,-1,-.18),rear);
      const crown=THREE.MathUtils.smoothstep(unit.y,.25,.86);
      flow.x+=(random(index+41)-.5)*.50+.12*Math.sin(root.z*180+root.x*110);flow.z+=(random(index+47)-.5)*.25;flow.projectOnPlane(normal).normalize();
      const edgeLength=THREE.MathUtils.lerp(.16,1,THREE.MathUtils.smoothstep(boundary-theta,0,.10));
      const length=THREE.MathUtils.lerp((parted<0?.020:.030)*(.58+.78*random(index+7)),(.005+.003*random(index+71))*(1+rear*.20),Math.max(side,rear))*edgeLength;
      const flyaway=random(index+97)>.98?(.00035+.0010*random(index+101))*(1-.6*Math.max(side,rear)):0;
      const sideways=new THREE.Vector3().crossVectors(flow,normal).normalize();
      for(let step=0;step<8;step++){
        const t=step/7,guide=root.clone().addScaledVector(flow,length*t);
        const q=guide.clone().sub(center).divide(radii).normalize();
        const wave=Math.sin(t*Math.PI*.86);
        const radial=q.clone().multiply(radii),direction=radial.clone().normalize(),bare=skinRadius(direction);
        const arch=Math.pow(Math.sin(t*Math.PI*.88),1.15);
        const elevation=length*(.10+.10*crown)*(.10+1.55*Math.pow(random(index+61),.8))*arch;
        const point=direction.multiplyScalar(bare+elevation+.00010).add(center);
        const clump=Math.sin(root.x*330+root.z*160)*(.000035+.00010*crown)*Math.sin(t*Math.PI);
        const individual=Math.sin(t*6.2831853+random(index+31)*6.2831853)*(.00011+.00013*crown)*t;
        point.addScaledVector(sideways,clump+individual).addScaledVector(normal,.00004+flyaway*t*t);
        guides[step].push(point.x,point.y,point.z);
      }
      const baseline=THREE.MathUtils.smoothstep(theta,1.10,1.49)*(1-THREE.MathUtils.smoothstep(front,.12,.72));
      const crownCoverage=1-THREE.MathUtils.smoothstep(theta,.3,1.20),frontal=THREE.MathUtils.smoothstep(front,.3,.95)*(1-THREE.MathUtils.smoothstep(theta,.65,1.23));
      const temporal=THREE.MathUtils.smoothstep(Math.abs(unit.x),.28,.78)*THREE.MathUtils.smoothstep(front,.05,.70);
      const birth=Math.min(.84,.02+.31*crownCoverage+.20*temporal+.37*random(index+23));
      const lockShade=.24+.76*random(index+239);
      traits.push(baseline,birth,lockShade,random(index+31));rootNormals.push(normal.x,normal.y,normal.z);rootFat.push(...fatAt(root));
    }
    const geometry=new THREE.InstancedBufferGeometry(),positions=[],indices=[];
    for(let segment=0;segment<8;segment++)for(const across of [-1,1])positions.push(across,segment/7,0);
    for(let segment=0;segment<7;segment++){const a=segment*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);
    const order=Array.from({length:traits.length/4},(_,i)=>i);for(let i=order.length-1;i>0;i--){const j=Math.floor(random(i+170003)*(i+1));[order[i],order[j]]=[order[j],order[i]];}
    const reorder=(values,width)=>new Float32Array(order.flatMap(i=>values.slice(i*width,(i+1)*width)));
    guides.forEach((points,index)=>geometry.setAttribute('aGuide'+index,new THREE.InstancedBufferAttribute(reorder(points,3),3)));
    geometry.setAttribute('aHairTraits',new THREE.InstancedBufferAttribute(reorder(traits,4),4));geometry.instanceCount=traits.length/4;
    geometry.setAttribute('aRootFat',new THREE.InstancedBufferAttribute(reorder(rootFat,3),3));
    const cameraLocal={value:new THREE.Vector3()},keyView={value:new THREE.Vector3()},fillView={value:new THREE.Vector3()},rimView={value:new THREE.Vector3()},time={value:0},motion=matchMedia('(prefers-reduced-motion: reduce)');
    const material=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthWrite:false,transparent:true,alphaToCoverage:false,
      uniforms:{uGrowth:this.progress,uToHead:{value:toHead},uCamera:cameraLocal,uKeyView:keyView,uFillView:fillView,uRimView:rimView,uTime:time,uWidthScale:{value:toHead.getMaxScaleOnAxis()},uViewportHeight:{value:720},uDensityScale:{value:1},uCapFat:{value:0}},
      vertexShader:`
        attribute vec3 aGuide0;attribute vec3 aGuide1;attribute vec3 aGuide2;attribute vec3 aGuide3;
        attribute vec3 aGuide4;attribute vec3 aGuide5;attribute vec3 aGuide6;attribute vec3 aGuide7;attribute vec4 aHairTraits;attribute vec3 aRootFat;uniform float uCapFat;
        uniform float uGrowth;uniform float uTime;uniform float uWidthScale;uniform float uViewportHeight;uniform mat4 uToHead;uniform vec3 uCamera;
        varying vec3 vTangent;varying vec3 vFacing;varying vec3 vView;varying vec4 vFiber;varying float vCoverage;
        vec3 guide(float i){if(i<.5)return aGuide0;if(i<1.5)return aGuide1;if(i<2.5)return aGuide2;if(i<3.5)return aGuide3;if(i<4.5)return aGuide4;if(i<5.5)return aGuide5;if(i<6.5)return aGuide6;return aGuide7;}
        vec3 curve(float t,float growth){
          float x=clamp(t*growth,0.0,1.0)*7.0,i=floor(x),f=fract(x);
          vec3 a=guide(max(0.0,i-1.0)),b=guide(i),c=guide(min(7.0,i+1.0)),d=guide(min(7.0,i+2.0));
          vec3 p=.5*((2.0*b)+(-a+c)*f+(2.0*a-5.0*b+4.0*c-d)*f*f+(-a+3.0*b-3.0*c+d)*f*f*f);
          float phase=uTime*1.7+aHairTraits.w*6.283+p.x*19.0;
          p+=vec3(sin(phase),.25*sin(phase*1.3),.5*cos(phase*.8))*.00030*t*t*growth;
          return (uToHead*vec4(p+aRootFat*uCapFat,1.0)).xyz;
        }
        void main(){
          float growth=mix(smoothstep(aHairTraits.y,aHairTraits.y+.23,uGrowth),1.0,aHairTraits.x);
          float lengthGrowth=growth*mix(mix(.55,1.0,uGrowth),1.0,1.0-aHairTraits.x);
          float t=position.y;vec3 center=curve(t,max(.0001,lengthGrowth));
          vec3 tangent=normalize(curve(min(1.0,t+.008),max(.0001,lengthGrowth))-curve(max(0.0,t-.008),max(.0001,lengthGrowth)));
          vec3 view=normalize(uCamera-center),side=normalize(cross(tangent,view));
          vec3 facing=normalize(cross(side,tangent));
          float physicalWidth=(.000014+.000013*aHairTraits.w)*uWidthScale*sqrt(growth)*pow(max(0.0,1.0-t),.5);
          vec4 centerView=modelViewMatrix*vec4(center,1.0);
          float pixelScale=projectionMatrix[1][1]*uViewportHeight*.5/max(.01,-centerView.z);
          float width=max(physicalWidth,.60/pixelScale);
          vCoverage=physicalWidth/width;
          vec3 point=center+side*position.x*width;
          vec4 viewPoint=modelViewMatrix*vec4(point,1.0);
          vTangent=normalize(mat3(modelViewMatrix)*tangent);vFacing=normalize(mat3(modelViewMatrix)*facing);vView=-viewPoint.xyz;
          vFiber=vec4(position.x*.5+.5,t,aHairTraits.z,aHairTraits.w);
          gl_Position=projectionMatrix*viewPoint;
        }`,
      fragmentShader:`
        uniform vec3 uKeyView;uniform vec3 uFillView;uniform vec3 uRimView;uniform float uDensityScale;varying vec3 vTangent;varying vec3 vFacing;varying vec3 vView;varying vec4 vFiber;varying float vCoverage;
        void main(){
          float coordinate=vFiber.x,aa=max(.015,fwidth(coordinate)*.5),distance=abs(coordinate-.5);
          float alpha=1.0-smoothstep(.44-aa,.44+aa,distance);
          alpha*=min(1.0,vCoverage*uDensityScale)*smoothstep(0.0,.045,vFiber.y)*(1.0-smoothstep(.94,1.0,vFiber.y));
          if(alpha<.012)discard;
          vec3 T=normalize(vTangent),N=normalize(vFacing),L=normalize(uKeyView),V=normalize(vView),H=normalize(L+V);
          vec3 primary=normalize(T+N*.12),secondary=normalize(T-N*.24);
          float primaryLobe=pow(sqrt(max(0.0,1.0-pow(dot(primary,H),2.0))),85.0);
          float secondaryLobe=pow(sqrt(max(0.0,1.0-pow(dot(secondary,H),2.0))),22.0);
          vec3 F=normalize(uFillView),R=normalize(uRimView);
          float diffuse=.36+.70*sqrt(max(0.0,1.0-pow(dot(T,L),2.0)))+.25*sqrt(max(0.0,1.0-pow(dot(T,F),2.0)))+.16*sqrt(max(0.0,1.0-pow(dot(T,R),2.0)));
          float shade=(.50+.55*vFiber.z+.16*vFiber.w)*mix(.50,1.0,smoothstep(0.0,.7,vFiber.y));
          float variation=.88+.20*sin(floor(coordinate)*17.1+vFiber.w*29.0);
          vec3 color=vec3(.052,.028,.015)*diffuse*shade*variation*mix(.84,1.14,vFiber.y);
          color+=vec3(.25,.18,.11)*primaryLobe*.08*shade+vec3(.11,.064,.031)*secondaryLobe*.06;
          float fillLobe=pow(sqrt(max(0.0,1.0-pow(dot(primary,normalize(F+V)),2.0))),45.0);
          float rimLobe=pow(sqrt(max(0.0,1.0-pow(dot(primary,normalize(R+V)),2.0))),60.0);
          color+=vec3(.12,.13,.15)*fillLobe*.035*shade+vec3(.13,.16,.18)*rimLobe*.07*shade;
          color+=vec3(.026,.012,.005)*pow(max(0.0,dot(-L,V)),4.0)*vFiber.y;
          gl_FragColor=vec4(color,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const sphereCenter=center.clone().applyMatrix4(toHead);let sphereRadius=0;
    for(const points of guides)for(let i=0;i<points.length;i+=3)sphereRadius=Math.max(sphereRadius,new THREE.Vector3(points[i],points[i+1],points[i+2]).applyMatrix4(toHead).distanceTo(sphereCenter));
    geometry.boundingSphere=new THREE.Sphere(sphereCenter,sphereRadius+.020);
    const reducedGeometry=count=>{
      const g=new THREE.InstancedBufferGeometry(),positions=[],indices=[];
      for(let i=0;i<count;i++)for(const side of [-1,1])positions.push(side,i/(count-1),0);
      for(let i=0;i<count-1;i++){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
      g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);
      for(const[name,attribute]of Object.entries(geometry.attributes))if(name!=='position')g.setAttribute(name,attribute);
      g.instanceCount=geometry.instanceCount;g.boundingSphere=geometry.boundingSphere.clone();return g;
    };
    const levels=[geometry,reducedGeometry(6),reducedGeometry(3)];this.mesh=new THREE.LOD();this.mesh.name='IndividualFlowHairFibres';
    const fiberMeshes=levels.map((g,i)=>{const mesh=new THREE.Mesh(g,material);mesh.name=['HairFibresNear','HairFibresPortrait','HairFibresBody'][i];mesh.castShadow=false;mesh.renderOrder=2;return mesh;});
    fiberMeshes.forEach((mesh,i)=>this.mesh.addLevel(mesh,[0,.60,1.60][i],.10));
    const viewport=new THREE.Vector2(),headWorld=new THREE.Vector3();
    const beforeRender=(_renderer,_scene,camera,activeGeometry)=>{camera.getWorldPosition(cameraLocal.value);this.mesh.getWorldPosition(headWorld);const distance=cameraLocal.value.distanceTo(headWorld),middle=THREE.MathUtils.lerp(1,.55,THREE.MathUtils.smoothstep(distance,.80,1.40)),fraction=THREE.MathUtils.lerp(middle,.25,THREE.MathUtils.smoothstep(distance,1.40,2.50));activeGeometry.instanceCount=Math.floor(order.length*fraction);material.uniforms.uDensityScale.value=1/fraction;material.uniforms.uCapFat.value=scalp?.morphTargetInfluences?.[scalp.morphTargetDictionary?.FatVolume]??0;this.mesh.worldToLocal(cameraLocal.value);keyView.value.set(-2.5,2.2,3.5).transformDirection(camera.matrixWorldInverse);fillView.value.set(2,1.6,3).transformDirection(camera.matrixWorldInverse);rimView.value.set(1.5,2.5,-2).transformDirection(camera.matrixWorldInverse);material.uniforms.uViewportHeight.value=_renderer.getDrawingBufferSize(viewport).y;time.value=motion.matches?0:performance.now()/1000;};
    fiberMeshes.forEach(mesh=>mesh.onBeforeRender=beforeRender);
    head.add(this.mesh);this.cards=geometry.instanceCount;this.strands=this.cards;this.maximumScalpTheta=maximumTheta;
  }
  update(progress){this.progress.value=THREE.MathUtils.clamp(progress,0,1);}
}

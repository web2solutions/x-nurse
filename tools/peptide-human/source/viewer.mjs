
import * as THREE from 'three';
import {BodyEffects} from './body-effects.mjs';
import productBuild from 'human-product-build';
import {HandInspection} from './hand-inspection.mjs';
import {HandCamera} from './hand-camera.mjs';
import {HandTissueCorrection} from './candidate/hand-tissue.mjs';
import {FacialIdentityProjection} from './candidate/facial-identity.mjs';
import {HeadSurfaceRefinement} from './candidate/head-surface-refinement.mjs';
import {CompositionNormals} from './candidate/composition-normals.mjs';
import {NeckSurfaceContinuity} from './candidate/neck-surface-continuity.mjs';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';



import {HairTransition} from './candidate/hair-groom.mjs';
import {ParameterMotion} from './candidate/transition-motion.mjs';
import {preserveJointVolume} from "./joint-volume.mjs";
import {improveNativeEyes} from './candidate/native-eye.mjs';
import {installVascularDetail} from './candidate/vascular-detail.mjs';
import {harmonizeHands} from './candidate/hand-surface.mjs';
import {harmonizeHead} from './candidate/head-surface.mjs';
import {unifyForehead} from './candidate/forehead-surface.mjs';
import {ReferenceBodyMapper} from './candidate/body-shape.mjs';
import {blendSkinTextures,installSoftBodySurface} from './candidate/skin-surface.mjs';
import {AnatomicalPoseCorrection} from './candidate/anatomical-pose.mjs';
import {PoseSequence} from './candidate/pose-sequence.mjs';
import {installSurfaceInspector} from './candidate/surface-inspector.mjs';

function softenSkinHighlights(material) {
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float skinMask=smoothstep(0.025,0.12,diffuseColor.r-diffuseColor.b);
      roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor,0.45,0.86),skinMask);`);
  };
  material.customProgramCacheKey=()=> 'skin-roughness-v1';
}

function limitTextureResolution(texture,maximum){
  const image=texture?.image;if(!image||Math.max(image.width,image.height)<=maximum)return;
  const scale=maximum/Math.max(image.width,image.height),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  const context=canvas.getContext('2d');if(!context)return;
  context.drawImage(image,0,0,canvas.width,canvas.height);texture.image=canvas;texture.needsUpdate=true;
}

class BodyCompositionPreview {
  constructor(model,metadata,athletic) {
    this.athletic=athletic;
    this.model=model;this.fat={value:.15};this.meshes=[];this.materials=[];
    this.motion=new ParameterMotion([metadata.baseWeightKg,metadata.baseBodyFatPercent],.28,[[55,130],[5,40]]);this.playing=false;this.pausedTarget=null;
    this.bodyMapper=metadata.volumeProfile?new ReferenceBodyMapper(metadata.volumeProfile):null;
    model.traverse(node=>{
      if(!node.isMesh||node.morphTargetDictionary?.LeanVolume===undefined)return;
      this.meshes.push(node);
      if(!['HumanSkin','HumanHead'].includes(node.material.name))return;
      const material=node.material;if(!material.map)return;this.materials.push(material);
      installSoftBodySurface(material,this.fat);
    });
    if(!this.meshes.length)throw new Error('O modelo não contém as deformações corporais.');
    this.weightInput=document.getElementById('avatar-weight');this.fatInput=document.getElementById('avatar-fat');
    this.button=document.getElementById('composition-play');
    for(const input of [this.weightInput,this.fatInput])input.addEventListener('input',()=>{
      this.playing=false;this.pausedTarget=null;this.button.textContent='Ver evolução corporal';
      this.motion.set([Number(this.weightInput.value),Number(this.fatInput.value)],matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.update(...this.motion.values);
    });
    this.button.addEventListener('click',()=>this.play());
    this.update(metadata.baseWeightKg,metadata.baseBodyFatPercent);
    document.getElementById('composition-control').hidden=false;
  }
  update(weight,percent) {
    const leanMass=weight*(1-percent/100),fatMass=weight*percent/100;
    const mapped=this.bodyMapper?.weights(weight,percent);
    const leanFactor=mapped?.lean??THREE.MathUtils.clamp(Math.sqrt(leanMass/68)-1,-.36,.42);
    const fatFactor=mapped?.fat??THREE.MathUtils.clamp((fatMass-12)/36,-.08,1.15);
    for(const mesh of this.meshes){
      mesh.morphTargetInfluences[mesh.morphTargetDictionary.LeanVolume]=leanFactor;
      mesh.morphTargetInfluences[mesh.morphTargetDictionary.FatVolume]=fatFactor;
      if(mesh.morphTargetDictionary.CentralFat!==undefined)mesh.morphTargetInfluences[mesh.morphTargetDictionary.CentralFat]=mapped?.central??0;
      if(mesh.morphTargetDictionary.SoftTissue!==undefined)mesh.morphTargetInfluences[mesh.morphTargetDictionary.SoftTissue]=mapped?.soft??0;
    }
    this.fat.value=percent/100;
    const vascularity=(1-THREE.MathUtils.smoothstep(percent,8,19))*THREE.MathUtils.smoothstep(leanMass,46,75);
    if(this.athletic)this.athletic.value=vascularity;
    document.getElementById('human').dataset.vascularity=vascularity.toFixed(4);
    for(const material of this.materials)material.normalScale.setScalar(material.name==='HumanHead' ? .20 : .55);
    if(this.playing){this.weightInput.value=String(Math.round(weight));this.fatInput.value=String(Math.round(percent));}
    document.getElementById('weight-state').value=Math.round(weight)+' kg';document.getElementById('fat-state').value=Math.round(percent)+'%';
    document.getElementById('human').dataset.weight=String(Math.round(weight));document.getElementById('human').dataset.bodyFat=String(Math.round(percent));
    document.getElementById('human').dataset.compositionMoving=String(this.motion.moving);
  }
  play() {
    if(this.playing){this.pausedTarget=this.destination;this.motion.pause();this.playing=false;this.button.textContent='Continuar evolução corporal';this.update(...this.motion.values);return;}
    const [weight,percent]=this.motion.values;
    const destination=this.pausedTarget??(percent>22.5?[75,5]:[120,40]);
    this.destination=destination;this.pausedTarget=null;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){this.motion.set(destination,true);this.playing=true;this.update(...destination);this.playing=false;return;}
    this.playing=true;this.button.textContent='Pausar evolução corporal';
    this.motion.travelTo(destination,Math.max(2,6.5*Math.abs(destination[1]-percent)/35));
  }
  tick(delta){
    if(!this.motion.moving&&!this.playing)return;
    this.update(...this.motion.tick(delta));
    if(this.playing&&!this.motion.travel&&this.motion.values.every((value,index)=>Math.abs(value-this.destination[index])<.01)){this.motion.set(this.destination,true);this.update(...this.destination);}
    if(this.playing&&!this.motion.moving){this.playing=false;this.button.textContent='Ver evolução corporal';}
  }
}

class HumanStage {
  constructor() {
    this.canvas=document.getElementById('human');
    this.active=true;this.canvas.dataset.active='true';
    const locale=new URLSearchParams(location.search).get('lang')==='en'?'en':'pt';
    document.documentElement.lang=locale==='en'?'en':'pt-BR';
    this.canvas.setAttribute('aria-label',locale==='en'
      ? 'Interactive human in 3D. Drag to rotate and use the wheel to zoom.'
      : 'Humano 3D interativo. Arraste para girar e use a roda para aproximar.');
    this.canvas.dataset.productBuild=productBuild;
    this.status=document.getElementById('status');
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(30,1,.01,100);
    this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,antialias:true,alpha:true});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.95;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;
    this.controls=new OrbitControls(this.camera,this.canvas);
    this.controls.enableDamping=true;this.controls.enablePan=false;this.controls.minDistance=.3;this.controls.maxDistance=7;
    this.controls.maxPolarAngle=Math.PI*.78;
    this.controls.addEventListener('start',()=>{this.cameraTravel=null;this.handManualOrbit=true;this.canvas.dataset.cameraMoving='false';});
    this.view='body';this.orbitAngle='front';this.athletic={value:0};this.environment();
    window.addEventListener('resize',()=>this.resize());
    document.querySelectorAll('button[data-view]').forEach(button=>button.addEventListener('click',()=>this.frame(button.dataset.view)));
    document.querySelectorAll('button[data-angle]').forEach(button=>button.addEventListener('click',()=>{this.orbitAngle=button.dataset.angle;this.frame(this.view);}));
    this.resize();
    this.lastFrame=performance.now();this.frameAverage=16.7;this.frameCounter=0;
    this.performanceFrames=[];this.performanceStarted=0;
    this.renderer.setAnimationLoop(time=>{
      const rawFrame=time-this.lastFrame,delta=Math.min(.05,Math.max(0,rawFrame/1000));this.lastFrame=time;
      if(!this.active||document.hidden){this.performanceStarted=0;this.performanceFrames=[];return;}
      if(this.model&&rawFrame<120){this.frameAverage=this.frameAverage*.97+rawFrame*.03;if(++this.frameCounter%60===0){this.canvas.dataset.frameMs=this.frameAverage.toFixed(2);this.canvas.dataset.fps=String(Math.round(1000/this.frameAverage));}}
      if(this.model&&this.poses?.playing){if(!this.performanceStarted){this.performanceStarted=time;this.performanceFrames=[];}this.performanceFrames.push(rawFrame);const elapsed=(time-this.performanceStarted)/1000;if(elapsed>=30){const frames=this.performanceFrames.toSorted((a,b)=>a-b),median=frames[Math.floor(frames.length*.5)],p95=frames[Math.floor(frames.length*.95)];this.canvas.dataset.performance=JSON.stringify({seconds:elapsed,frames:frames.length,medianMs:median,p95Ms:p95,medianFps:1000/median,dpr:this.renderer.getPixelRatio()});this.performanceStarted=0;}}
      else this.performanceStarted=0;
      if(this.model&&this.frameCounter>180&&this.frameAverage>22&&this.renderer.getPixelRatio()>1){this.renderer.setPixelRatio(1);this.resize();this.frameCounter=0;}
      if(!this.sceneReady)return;
      this.hair?.tick(delta);this.composition?.tick(delta);this.effects?.tick(delta);this.poses?.tick(delta);this.anatomicalPose?.update(this.poses.time);this.compositionNormals?.update();this.effects?.afterPose();
      this.followHand();
      const shadowState=[this.poses?.time,...(this.composition?.motion.values??[])].join(',');
      if(this.model&&shadowState!==this.lastShadowState){this.renderer.shadowMap.needsUpdate=true;this.lastShadowState=shadowState;}
      if(this.cameraTravel)this.advanceCamera(delta);else this.controls.update();
      this.handInspection?.update();
      this.canvas.dataset.normalMode=this.compositionNormals?.mode??"pending";
      const stillState=[this.effects?.signature(),this.poses.time,...this.composition.motion.values,...this.hair.motion.values,...this.camera.position.toArray(),...this.controls.target.toArray(),this.canvas.width,this.canvas.height].join(',');
      if(this.poses.reduced.matches&&!this.cameraTravel&&!this.composition.motion.moving&&!this.hair.motion.moving&&stillState===this.lastStillState)return;
      this.lastStillState=stillState;
      this.renderSequence=(this.renderSequence??0)+1;
      this.renderer.render(this.scene,this.camera);
      this.canvas.dataset.renderSequence=String(this.renderSequence);
      this.canvas.dataset.handDrawn=String(this.handDrawnFrame===this.renderSequence);
      this.canvas.dataset.renderedHand=JSON.stringify(this.view.startsWith('hands')?this.handCamera.renderedBounds(this.view==='hands-right'?'Right':'Left',this.camera):null);
      this.canvas.dataset.renderedEffect=JSON.stringify(this.effects?.renderedState());
      this.canvas.dataset.renderedCamera=JSON.stringify({position:this.camera.position.toArray(),target:this.controls.target.toArray(),fov:this.camera.fov,dpr:this.renderer.getPixelRatio(),width:this.canvas.width,height:this.canvas.height});
      this.canvas.dataset.renderedState=JSON.stringify({poseTime:this.poses?.time.toFixed(3),weight:this.composition?.motion.values[0].toFixed(5),bodyFat:this.composition?.motion.values[1].toFixed(5),hair:this.hair?.motion.values[0].toFixed(6),view:this.view,angle:this.orbitAngle,cameraMoving:this.canvas.dataset.cameraMoving,material:this.canvas.dataset.inspectionMaterial??'pbr',anatomicalCorrection:Boolean(this.anatomicalPose),isolated:this.canvas.dataset.inspectionIsolated==='true',normalsReady:this.compositionNormals?.ready??true});
    });
  }
  environment() {
    const generator=new THREE.PMREMGenerator(this.renderer);
    const environment=new RoomEnvironment();
    this.scene.environment=generator.fromScene(environment,.04).texture;
    this.scene.environmentIntensity=.45;
    environment.dispose();generator.dispose();
    this.scene.add(new THREE.HemisphereLight(0xd4e7f7,0x203038,.6));
    const key=new THREE.DirectionalLight(0xffe9d6,3.0);key.position.set(-2.5,3.2,3.5);key.castShadow=true;
    key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-2;key.shadow.camera.right=2;key.shadow.camera.top=3;key.shadow.camera.bottom=-1;key.shadow.bias=-.00015;key.shadow.normalBias=.008;
    this.scene.add(key,key.target);key.target.position.set(0,1,0);
    const fill=new THREE.DirectionalLight(0xc5ddf1,1.0);fill.position.set(2,1.6,3);this.scene.add(fill);
    const edge=new THREE.DirectionalLight(0x8fc6df,2.2);edge.position.set(1.5,2.5,-2);this.scene.add(edge);
    key.shadow.radius=4;
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.ShadowMaterial({opacity:.23}));floor.rotation.x=-Math.PI/2;floor.position.y=-.007;floor.receiveShadow=true;this.scene.add(floor);
  }
  resize() {
    const width=innerWidth,height=innerHeight;
    this.renderer.setSize(width,height,false);this.camera.aspect=width/height;this.camera.updateProjectionMatrix();
    if(this.model&&this.view==='body')this.frame('body',true);
    else if(this.model&&this.view.startsWith('hands'))this.frame(this.view,true);
  }
  frame(view,immediate=false) {
    if(!this.model)return;
    this.handManualOrbit=false;
    if(view!==this.view)this.orbitAngle=view==='back'?'back':'front';this.view=view;this.canvas.dataset.cameraMoving=String(!immediate&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
    document.querySelector('main').dataset.view=view;
    document.querySelectorAll('button[data-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view===view)));
    const face=view==='face',hands=view.startsWith('hands');
    const hand=hands?this.handFrame(view==='hands-right'?'Right':'Left'):null;
    const head=face?this.faceFrame():null;
    const effect=view==='effect'?this.effects?.focusFrame():null;
    const target=effect?.center??hand?.center??head?.center??new THREE.Vector3(0,face ? 1.59 : .96,face ? .04 : 0);
    const fit=Math.max(1.8, this.dimensions.x/this.camera.aspect)/Math.tan(THREE.MathUtils.degToRad(15))*.68;
    const overlayTop=(this.canvas.clientHeight+18),renderHeight=this.canvas.clientHeight;
    const bottomSlope=Math.max(.35,2*(overlayTop-18)/renderHeight-1);
    const bodyFit=renderHeight<840?Math.max(fit,(target.y+.020)/(Math.tan(THREE.MathUtils.degToRad(15))*bottomSlope)+.12):fit;
    const distance=effect?.distance??(hands?hand.distance:face?(head?.distance??1.04):bodyFit);
    this.controls.maxDistance=Math.max(7,bodyFit*1.3);
    document.querySelectorAll('button[data-angle]').forEach(button=>{button.setAttribute('aria-pressed',String(button.dataset.angle===this.orbitAngle));button.textContent=hands?({front:'Dorso',side:'Lateral',back:'Palma'}[button.dataset.angle]):({front:'Frente',side:'Perfil',back:'Costas'}[button.dataset.angle]);});
    const direction=hands?hand.direction:this.orbitAngle==='side'?new THREE.Vector3(1,0,0):new THREE.Vector3(0,0,this.orbitAngle==='back'?-1:1);
    const position=target.clone().addScaledVector(direction,distance);
    if(immediate||matchMedia('(prefers-reduced-motion: reduce)').matches){this.cameraTravel=null;this.camera.position.copy(position);this.controls.target.copy(target);this.camera.lookAt(target);this.controls.update();return;}
    const start=new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    const end=new THREE.Spherical().setFromVector3(position.clone().sub(target));
    end.theta=start.theta+Math.atan2(Math.sin(end.theta-start.theta),Math.cos(end.theta-start.theta));
    if(this.cameraTravel)start.theta=this.cameraTravel.values[2];
    end.theta=start.theta+Math.atan2(Math.sin(end.theta-start.theta),Math.cos(end.theta-start.theta));
    this.cameraTravel??=new ParameterMotion([start.radius,start.phi,start.theta,...this.controls.target.toArray()],.38,[[.3,this.controls.maxDistance],[.01,Math.PI*.78]]);
    this.cameraTravel.bounds[0]=[.3,this.controls.maxDistance];
    this.cameraTravel.set([end.radius,end.phi,end.theta,...target.toArray()]);
  }
  faceFrame(){
    let frame=null;this.model.updateMatrixWorld(true);
    this.model.traverse(node=>{if(frame||!node.isSkinnedMesh||!['HeadSkin','HumanSkin'].includes(node.userData.reviewMaterialName??node.material.name))return;const index=node.skeleton.bones.findIndex(bone=>bone.name.replace(/^mixamorig[:_]?/i,'')==='Head');if(index<0)return;const matrix=node.skeleton.bones[index].matrixWorld.clone().multiply(node.skeleton.boneInverses[index]).multiply(node.bindMatrix);frame={center:new THREE.Vector3(0,.858,.020).applyMatrix4(matrix),distance:.72};});return frame;
  }
  handFrame(side='Left'){
    return this.handCamera.frame(side,this.camera.aspect,this.orbitAngle);
  }
  followHand(){
    if(!this.view.startsWith('hands')||(!this.poses.playing&&!this.composition.motion.moving))return;
    const hand=this.handFrame(this.view==='hands-right'?'Right':'Left');
    const offset=this.camera.position.clone().sub(this.controls.target);
    this.cameraTravel=null;this.canvas.dataset.cameraMoving='false';
    this.controls.target.copy(hand.center);
    this.camera.position.copy(hand.center).add(this.handManualOrbit?offset:hand.direction.clone().multiplyScalar(hand.distance));
    this.camera.lookAt(hand.center);
  }
  advanceCamera(delta){
    const [radius,phi,theta,x,y,z]=this.cameraTravel.tick(delta);
    const spherical=new THREE.Spherical(radius,phi,theta);
    this.controls.target.set(x,y,z);
    this.camera.position.setFromSpherical(spherical).add(this.controls.target);this.camera.lookAt(this.controls.target);
    if(!this.cameraTravel.moving){this.cameraTravel=null;this.canvas.dataset.cameraMoving='false';this.controls.update();}
  }
  async load() {
    const started=performance.now();
    const query=new URLSearchParams(location.search);
    const requested=query.get('asset')??'candidate-human-preview.glb';
    if(!/^[a-zA-Z0-9_.-]+\.glb$/.test(requested))throw new Error('Nome de modelo inválido.');
    const manager=new THREE.LoadingManager();
    manager.addHandler(/\.(png|jpe?g)(\?.*)?$/i,new THREE.TextureLoader(manager));
    const loader=new GLTFLoader(manager);
    const gltf=await loader.loadAsync(requested);
    this.model=gltf.scene;
    let triangles=0,vertices=0,textured=false,bones=0;
    this.model.traverse(node=>{
      if(node.isBone)bones++;
      if(!node.isMesh)return;
      if(node.material.name==='HandSkin'){
        const beforeRender=node.onBeforeRender;
        node.onBeforeRender=(...args)=>{beforeRender.apply(node,args);this.handDrawnFrame=this.renderSequence;};
      }
      const geometry=node.geometry;
      if(!geometry.attributes.normal)geometry.computeVertexNormals();
      triangles+=(geometry.index?.count??geometry.attributes.position.count)/3;vertices+=geometry.attributes.position.count;
      node.castShadow=node.material.name!=='ScalpSurface';node.receiveShadow=!['ScalpSurface','BaldScalp'].includes(node.material.name);
      const materials=Array.isArray(node.material)?node.material:[node.material];
      for(const material of materials) {
        limitTextureResolution(material.map,4096);
        limitTextureResolution(material.normalMap,4096);limitTextureResolution(material.roughnessMap,2048);limitTextureResolution(material.metalnessMap,2048);
        textured||=Boolean(material.map);
        material.metalness=0;
        material.roughness=material.roughnessMap ? .8 : .65;
        material.envMapIntensity=.7;
        if(material.name==='ScalpSurface'){material.roughnessMap=null;material.color.setRGB(1,1,1);material.roughness=.70;}
        if(material.normalScale)material.normalScale.setScalar(material.name==='ScalpSurface' ? .2 : .55);
        if(['HumanSkin','HumanHead','ScalpSurface','HeadSkin'].includes(material.name))softenSkinHighlights(material);
        material.needsUpdate=true;
      }
    });
    this.scene.add(this.model);
    const box=new THREE.Box3().setFromObject(this.model);const size=box.getSize(new THREE.Vector3());
    const scale=1.8/size.y;this.model.scale.multiplyScalar(scale);
    const center=box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
    this.model.position.x-=center.x;this.model.position.z-=center.z;this.model.position.y-=box.min.y*scale;
    this.model.updateMatrixWorld(true);this.dimensions=new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3());
    this.handCamera=new HandCamera(this.model);
    const hairMetadata=gltf.userData?.hairPreview??gltf.parser.json.extras?.hairPreview;
    if(hairMetadata){this.hair=new HairTransition(this.model,hairMetadata,null);}
    const compositionMetadata=gltf.userData?.bodyComposition??gltf.parser.json.extras?.bodyComposition;
    if(compositionMetadata)this.composition=new BodyCompositionPreview(this.model,compositionMetadata,this.athletic);
    const bodyTextureIndex=gltf.parser.json.materials.findIndex(material=>material.name==='BodyTexture4K');
    if(bodyTextureIndex>=0&&!gltf.parser.json.extras?.renderTextureOptimization?.bodyMapsReady){const info=gltf.parser.json.materials[bodyTextureIndex],normalMap=await gltf.parser.getDependency('texture',info.normalTexture.index),roughnessMap=await gltf.parser.getDependency('texture',info.pbrMetallicRoughness.metallicRoughnessTexture.index);limitTextureResolution(normalMap,2048);limitTextureResolution(roughnessMap,2048);blendSkinTextures(this.model,{normalMap,roughnessMap});}
    harmonizeHands(this.model,this.composition?.fat??{value:.15});
    harmonizeHead(this.model,this.composition?.fat??{value:.15});
    installVascularDetail(this.model,this.athletic);
    improveNativeEyes(this.model);
    unifyForehead(this.model);
    const irisTexture=await new THREE.TextureLoader().loadAsync("./candidate/eye-brown-cc0.png");irisTexture.colorSpace=THREE.SRGBColorSpace;irisTexture.anisotropy=4;
    this.headRefinement=new HeadSurfaceRefinement(this.model,irisTexture);
    this.neckContinuity=new NeckSurfaceContinuity(this.model);
    const actorTexture=await new THREE.TextureLoader().loadAsync("./candidate/actor-face-reference.png");actorTexture.colorSpace=THREE.SRGBColorSpace;actorTexture.anisotropy=4;this.facialIdentity=new FacialIdentityProjection(this.model,actorTexture);
    preserveJointVolume(this.model);
    this.compositionNormals=await CompositionNormals.create(this.model);
    const motionMetadata=gltf.parser.json.extras?.motionStudy;
    if(motionMetadata){this.poses=new PoseSequence(this.model,gltf.animations,motionMetadata,this.canvas);this.poses.onSeek=()=>{if(this.view==='face'||this.view.startsWith('hands'))this.frame(this.view);};}
    this.anatomicalPose=new AnatomicalPoseCorrection(this.model,gltf.animations.find(clip=>clip.name==='BodybuildingFlow'),this.composition,this.canvas);this.anatomicalPose.update(this.poses.time);this.handTissueCorrection=new HandTissueCorrection(this.model,this.anatomicalPose.handTissue);
    if(new URLSearchParams(location.search).get('play')==='1'&&!this.poses.reduced.matches){this.poses.playing=true;this.poses.updateControls();}
    document.getElementById('mesh-info').textContent=this.hair?`${this.hair.groom.strands.toLocaleString('pt-BR')} fios curvos · rig articulado`:`${Math.round(triangles).toLocaleString('pt-BR')} triângulos`;
    document.getElementById('caption').textContent=textured?'Pele PBR · luz de estúdio':'Boca regularizada · mechas soltas removidas';
    document.getElementById('stage-label').textContent=textured?'HUMANO · COMPOSIÇÃO E CABELO':'MALHA CORRIGIDA · INSPEÇÃO';
    this.model.traverse(node=>{if(node.isSkinnedMesh)node.userData.reviewMaterialName=node.material.name;});
    installSurfaceInspector(this);
    this.handInspection=new HandInspection(this);
    this.effects=new BodyEffects(this);
    this.sceneReady=true;this.canvas.dataset.loaded='true';this.canvas.dataset.bones=String(bones);this.canvas.dataset.textured=String(textured);this.canvas.dataset.loadMs=String(Math.round(performance.now()-started));
    this.status.hidden=true;this.frame('body',true);
    const gl=this.renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');this.canvas.dataset.gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);this.canvas.dataset.maximumScalpTheta=String(this.hair?.groom.maximumScalpTheta);
  }
}
const stage=new HumanStage();


class ProductHumanBridge {
  constructor(stage) {
    this.stage = stage;
    window.addEventListener('message', event => this.receive(event));
    stage.poses.reduced.addEventListener('change', () => this.report());
    this.report();
  }
  report() {
    window.parent.postMessage({ type: 'peptide-human-state', ready: true, playing: this.stage.poses.playing, build: 'c809ee1b99f0ef075212327b9b21d543683681e1420d954c6e1cfed61df9eb8c' }, location.origin);
  }
  receive(event) {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    const value = event.data;
    if (!value || value.type !== 'peptide-human-command') return;
    const stage = this.stage;
    if (value.command === 'play' && typeof value.value === 'boolean') {
      stage.poses.playing = value.value && !stage.poses.reduced.matches;
      stage.poses.updateControls();
    } else if (value.command === 'active' && typeof value.value === 'boolean') {
      stage.active = value.value;
      stage.canvas.dataset.active = String(value.value);
    } else if (value.command === 'pose' && [1,6,13,22,30].includes(value.value)) {
      stage.poses.time = value.value; stage.poses.playing = false; stage.poses.apply();
      stage.anatomicalPose.update(value.value); stage.frame(stage.view);
    } else if (value.command === 'view' && ['body','face','back','effect','hands-left','hands-right'].includes(value.value)) {
      stage.frame(value.value);
    } else if (value.command === 'scene') {
      stage.effects.setScene(value.value);
    } else if (value.command === 'age') {
      stage.effects.setAge(value.value);
    } else if (value.command === 'appearance' && ['dark','light'].includes(value.value)) {
      document.documentElement.style.colorScheme = value.value;
    } else if (value.command === 'zoom' && [-1,1].includes(value.value)) {
      stage.handManualOrbit=true;
      stage.cameraTravel = null;
      const offset = stage.camera.position.clone().sub(stage.controls.target);
      const distance = THREE.MathUtils.clamp(offset.length() * (value.value > 0 ? .82 : 1.22), .3, stage.controls.maxDistance);
      stage.camera.position.copy(stage.controls.target).add(offset.setLength(distance));
      stage.controls.update();
    }
    this.report();
  }
}
stage.load().then(() => {
  stage.poses.time = 6; stage.poses.apply(); stage.anatomicalPose.update(6);
  stage.poses.playing = !stage.poses.reduced.matches; stage.poses.updateControls();
  new ProductHumanBridge(stage);
}).catch(error => {
  console.error(error);
  window.parent.postMessage({ type: 'peptide-human-state', ready: false, failed: true }, location.origin);
});

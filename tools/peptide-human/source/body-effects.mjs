import * as THREE from 'three';
import { ParameterMotion } from './candidate/transition-motion.mjs';

const features = new Set([
  'adiposity', 'lean', 'visceral', 'hair', 'skin', 'expression', 'scar', 'inflammation',
  'pigment', 'appetite', 'metabolic', 'endocrine', 'repair', 'neural', 'sleep', 'immune',
  'bone', 'vascular', 'respiratory', 'cellular', 'reproductive', 'pain',
]);
const anchors = {
  body: [0, .63, .085], face: [0, .86, .068], scalp: [0, .925, .015],
  abdomen: [.015, .58, .085], arm: [-.21, .65, .025], leg: [.07, .20, .04],
  chest: [0, .69, .085], head: [0, .88, .06], joint: [.07, .29, .05],
  skin: [-.16, .70, .05], pelvis: [0, .44, .07],
};
const surfaceFeatures = ['skin', 'expression', 'scar', 'inflammation', 'pigment'];
const identifier = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A region fixed to an actual corrected, morphed and skinned vertex. */
class SkinAttachment {
  constructor(model, region) {
    const reference = new THREE.Vector3(...anchors[region]);
    let distance = Infinity;
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh || !['HumanSkin', 'HumanHead', 'HandSkin'].includes(
        mesh.userData.reviewMaterialName ?? mesh.material.name,
      )) return;
      const vertices = mesh.geometry.attributes.position;
      const point = new THREE.Vector3();
      for (let at = 0; at < vertices.count; at += 1) {
        point.fromBufferAttribute(vertices, at);
        const next = point.distanceToSquared(reference);
        if (next < distance) { distance = next; this.mesh = mesh; this.index = at; }
      }
    });
    this.point = new THREE.Vector3();
  }

  update() {
    if (!this.mesh) return this.point;
    this.mesh.getVertexPosition(this.index, this.point);
    return this.point.applyMatrix4(this.mesh.matrixWorld);
  }
}

/** Localized explanatory tissue, never a replacement human or a measured organ response. */
class TissueMechanism {
  constructor(stage, channel) {
    this.stage = stage;
    this.channel = channel;
    this.attachment = new SkinAttachment(stage.model, channel.region);
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    this.disposables = [];
    this.parts = [];
    this.warm = new THREE.MeshStandardMaterial({
      color: '#e76624', roughness: .48, transparent: true, opacity: .76,
    });
    this.cool = new THREE.MeshStandardMaterial({
      color: '#00a888', roughness: .46, transparent: true, opacity: .78,
    });
    this.membrane = new THREE.MeshStandardMaterial({
      color: '#338ced', roughness: .34, transparent: true, opacity: .36,
      depthWrite: false,
    });
    this.line = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: .75 });
    this.disposables.push(this.warm, this.cool, this.membrane, this.line);
    this.build();
  }

  sphere(radius, material, point) {
    const geometry = new THREE.SphereGeometry(radius, 16, 10);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(point);
    this.group.add(mesh); this.disposables.push(geometry);
    return mesh;
  }

  build() {
    const kind = this.channel.feature;
    if (['adiposity', 'visceral', 'cellular', 'immune', 'inflammation'].includes(kind)) {
      for (let i = 0; i < 7; i += 1) {
        const point = new THREE.Vector3(
          i === 0 ? 0 : Math.cos(i * Math.PI / 3) * .036,
          i === 0 ? 0 : Math.sin(i * Math.PI / 3) * .036, 0,
        );
        this.sphere(.021, this.membrane, point);
        const core = this.sphere(.013, this.warm, point);
        this.parts.push({ core, point });
      }
      return;
    }
    if (['repair', 'bone', 'pain'].includes(kind)) {
      for (let i = 0; i < 14; i += 1) {
        const geometry = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
        ]);
        const line = new THREE.Line(geometry, this.line);
        this.group.add(line); this.disposables.push(geometry);
        this.parts.push({ line, index: i });
      }
      return;
    }
    const points = [new THREE.Vector3(-.055, .025, 0),
      new THREE.Vector3(0, -.015, 0), new THREE.Vector3(.055, .025, 0)];
    this.path = new THREE.CatmullRomCurve3(points);
    const geometry = new THREE.TubeGeometry(this.path, 32, .0018, 6, false);
    this.group.add(new THREE.Mesh(geometry, this.cool)); this.disposables.push(geometry);
    points.forEach(point => {
      this.sphere(.017, this.membrane, point);
      this.sphere(.006, this.cool, point);
    });
    for (let i = 0; i < 4; i += 1) {
      this.parts.push({ core: this.sphere(.0035, this.warm, new THREE.Vector3()), index: i });
    }
  }

  update(amount, time) {
    const { camera } = this.stage;
    const point = this.attachment.update();
    this.group.position.copy(point).addScaledVector(
      camera.position.clone().sub(point).normalize(), .035,
    );
    this.group.quaternion.copy(camera.quaternion);
    const kind = this.channel.feature;
    this.parts.forEach((part, i) => {
      if (part.point) {
        const lipid = ['adiposity', 'visceral'].includes(kind);
        part.core.scale.setScalar(lipid ? 1 - .60 * amount : 1 - .28 * amount);
        part.core.material = ['immune', 'inflammation'].includes(kind) && amount > .6
          ? this.cool : this.warm;
      } else if (part.line) {
        const positions = part.line.geometry.attributes.position;
        for (let at = 0; at < 3; at += 1) {
          const x = (at - 1) * .055;
          const aligned = (i - 6.5) * .006;
          const irregular = Math.sin(i * 3.1 + at * 2.3) * .04;
          positions.setXYZ(at, x, THREE.MathUtils.lerp(irregular, aligned, amount), 0);
        }
        positions.needsUpdate = true;
      } else if (this.path) {
        const progress = (amount * .65 + time * .13 + i / 4) % 1;
        part.core.position.copy(this.path.getPoint(progress));
      }
    });
  }

  dispose() {
    this.group.removeFromParent();
    this.disposables.forEach(item => item.dispose());
  }
}

/** Compose authored illustration channels with the retained V39 anatomy correction runtime. */
export class BodyEffects {
  constructor(stage) {
    this.stage = stage;
    this.compound = '';
    this.channels = [];
    this.channelSignature = '';
    this.focus = '';
    this.base = [...stage.composition.motion.values];
    this.motion = new ParameterMotion([0, 0, 0, 0, 0, 0], .24,
      Array.from({ length: 6 }, () => [0, 1]));
    this.surface = { value: new THREE.Vector4() };
    this.active = { value: new THREE.Vector4() };
    this.pigment = { value: 0 };
    this.age = { value: 0 };
    this.scarPoint = { value: new THREE.Vector3(...anchors.leg) };
    this.elapsed = 0;
    stage.model.traverse(mesh => {
      if (!mesh.isMesh || !['HumanSkin', 'HumanHead', 'HandSkin'].includes(mesh.material.name)) return;
      this.installSurface(mesh.material);
    });
  }

  static valid(scene) {
    return scene && typeof scene.compound === 'string' && identifier.test(scene.compound)
      && scene.compound.length <= 120 && Array.isArray(scene.channels) && scene.channels.length <= 16
      && scene.channels.every(item => item && typeof item.id === 'string' && identifier.test(item.id)
        && features.has(item.feature) && Object.hasOwn(anchors, item.region)
        && ['appearance', 'mechanism'].includes(item.mode)
        && Number.isFinite(item.amount) && item.amount >= 0 && item.amount <= 1);
  }

  setScene(scene) {
    if (!BodyEffects.valid(scene)) return false;
    const changed = scene.compound !== this.compound;
    this.compound = scene.compound;
    this.channels = scene.channels;
    this.channelSignature = this.channels.map(channel =>
      [channel.id, channel.feature, channel.mode, channel.region, channel.amount].join(':')).join(';');
    this.focus = typeof scene.focus === 'string' ? scene.focus : '';
    const physical = feature => this.channels.find(item => item.mode === 'appearance'
      && item.feature === feature);
    const fat = physical('adiposity');
    const lean = physical('lean');
    const percent = fat ? 35 - 12 * fat.amount : lean ? 22 : this.base[1];
    const leanMass = fat || lean ? 68 + (lean ? 4 * lean.amount : 0)
      : this.base[0] * (1 - this.base[1] / 100);
    const weight = leanMass / (1 - percent / 100);
    this.stage.composition.playing = false;
    this.stage.composition.motion.set([weight, percent], changed || this.stage.poses.reduced.matches);
    this.stage.composition.update(...this.stage.composition.motion.values);
    const hair = physical('hair');
    this.stage.hair.playing = false;
    this.stage.hair.motion.set([hair ? .08 + .92 * hair.amount : 1],
      changed || this.stage.poses.reduced.matches);
    this.stage.hair.paint(this.stage.hair.motion.values[0]);
    const values = surfaceFeatures.map(feature => physical(feature)?.amount ?? 0);
    this.motion.set([...values, physical('visceral')?.amount ?? 0],
      changed || this.stage.poses.reduced.matches);
    this.active.value.set(...surfaceFeatures.slice(0, 4).map(feature => physical(feature) ? 1 : 0));
    const scar = physical('scar');
    if (scar) this.scarPoint.value.set(...anchors[scar.region]);
    const focus = this.channels.find(item => item.id === this.focus);
    const mechanism = focus?.mode === 'mechanism' ? focus : null;
    const identity = mechanism ? [mechanism.id, mechanism.feature, mechanism.region].join(':') : '';
    if (identity !== this.mechanismId) {
      this.mechanism?.dispose();
      this.mechanism = mechanism ? new TissueMechanism(this.stage, mechanism) : null;
      this.mechanismId = identity;
    }
    this.stage.canvas.dataset.effectScene = JSON.stringify(scene);
    return true;
  }

  setAge(value) {
    if (Number.isFinite(value) && value >= 0 && value <= 1) this.age.value = value;
  }

  tick(delta) {
    const values = this.motion.tick(delta);
    this.surface.value.set(...values.slice(0, 4));
    this.pigment.value = this.channels.some(item => item.mode === 'appearance'
      && item.feature === 'pigment') ? values[4] : 0;
    if (this.channels.some(item => item.mode === 'appearance' && item.feature === 'visceral')) {
      const composition = this.stage.composition;
      const mapped = composition.bodyMapper.weights(...composition.motion.values);
      composition.meshes.forEach(mesh => {
        mesh.morphTargetInfluences[mesh.morphTargetDictionary.CentralFat] = mapped.central
          + .30 * (1 - values[5]);
      });
    }
    this.elapsed += delta;
  }

  afterPose() {
    if (this.mechanism) {
      const channel = this.channels.find(item => item.id === this.focus);
      this.mechanism.update(channel?.amount ?? 0, this.stage.poses.reduced.matches ? 0 : this.elapsed);
    }
  }

  signature() {
    return [this.compound, this.focus, this.age.value, ...this.motion.values,
      ...this.active.value.toArray(), this.channelSignature].join(',');
  }

  renderedState() {
    return { compound: this.compound, focus: this.focus,
      channels: this.channels, surfaces: this.motion.values.slice(), age: this.age.value,
      composition: this.stage.composition.motion.values.slice(),
      hair: this.stage.hair.motion.values[0], mechanism: this.mechanismId ?? '' };
  }

  focusFrame() {
    const channel = this.channels.find(item => item.id === this.focus) ?? this.channels[0];
    if (!channel || channel.region === 'body') return null;
    if (!this.focusAttachment || this.focusRegion !== channel.region) {
      this.focusAttachment = new SkinAttachment(this.stage.model, channel.region);
      this.focusRegion = channel.region;
    }
    return { center: this.focusAttachment.update().clone(),
      distance: ['face', 'scalp', 'head'].includes(channel.region) ? .86 : .95 };
  }

  installSurface(material) {
    const previous = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
      previous.call(material, shader);
      Object.assign(shader.uniforms, { uEffectSurface: this.surface, uEffectActive: this.active,
        uEffectPigment: this.pigment, uReferenceAge: this.age, uScarPoint: this.scarPoint });
      shader.vertexShader = 'varying vec3 vEffectRest;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vEffectRest=position;');
      shader.fragmentShader = `
        uniform vec4 uEffectSurface; uniform vec4 uEffectActive;
        uniform float uEffectPigment; uniform float uReferenceAge;
        uniform vec3 uScarPoint; varying vec3 vEffectRest;
        float effectHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
        float effectNoise(vec3 p){
          vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
          return mix(mix(mix(effectHash(i),effectHash(i+vec3(1,0,0)),f.x),
            mix(effectHash(i+vec3(0,1,0)),effectHash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(effectHash(i+vec3(0,0,1)),effectHash(i+vec3(1,0,1)),f.x),
            mix(effectHash(i+vec3(0,1,1)),effectHash(i+vec3(1,1,1)),f.x),f.y),f.z);
        }
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
        float effectHeight=0.0;
        float effectSkin=max(uReferenceAge,uEffectActive.x*(1.0-uEffectSurface.x)*.62);
        float effectLines=max(uReferenceAge,uEffectActive.y*(1.0-uEffectSurface.y)*.80);
        if(effectSkin+effectLines+uEffectActive.z+uEffectActive.w+uEffectPigment>0.001){
          vec3 p=vEffectRest;
          float front=smoothstep(.006,.038,p.z);
          float face=smoothstep(.802,.827,p.y)*front;
          float brow=exp(-pow((p.y-.891)/.018,2.0))*exp(-pow(p.x/.050,4.0))*front;
          float temple=exp(-pow((abs(p.x)-.038)/.013,2.0)-pow((p.y-.865)/.012,2.0))*front;
          float mouth=exp(-pow((abs(p.x)-.022)/.009,2.0)-pow((p.y-.836)/.017,2.0))*front;
          float neck=exp(-pow((p.y-.797)/.020,2.0));
          float fingers=smoothstep(.25,.31,abs(p.x));
          float creases=pow(.5+.5*sin(p.y*1390.0+sin(p.x*110.0)*.75),10.0)*brow;
          creases+=pow(.5+.5*sin(atan(p.y-.865,abs(p.x)-.038)*8.0),12.0)*temple;
          creases+=pow(.5+.5*sin((abs(p.x)-.014+(p.y-.84)*.25)*1700.0),14.0)*mouth*.55;
          creases+=pow(.5+.5*sin(p.y*1050.0+sin(p.x*80.0)),14.0)*neck*.36;
          creases+=pow(.5+.5*sin((p.y+p.x*.18)*1450.0),14.0)*fingers*.20;
          float noise=effectNoise(p*650.0);
          float mottling=smoothstep(.62,.86,effectNoise(p*185.0));
          diffuseColor.rgb*=1.0-effectSkin*(mottling*.10+noise*.025);
          diffuseColor.rgb*=1.0-effectLines*creases*.17;
          effectHeight=-effectLines*creases*.000055-effectSkin*noise*.000004;
          float scarAxis=(p.y-uScarPoint.y)+(p.x-uScarPoint.x)*.35;
          float scar=exp(-pow(scarAxis/(.0018-.0006*uEffectSurface.z),2.0))
            *exp(-pow((p.x-uScarPoint.x)/.026,4.0))
            *exp(-pow((p.z-uScarPoint.z)/.030,4.0));
          float scarStrength=uEffectActive.z*(1.0-.76*uEffectSurface.z);
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.12,.76,.72),scar*scarStrength*.48);
          effectHeight+=scar*scarStrength*.00009;
          float localSkin=exp(-pow((p.y-.66)/.050,2.0)-pow((p.x+.10)/.045,2.0))*front;
          float redness=uEffectActive.w*(1.0-uEffectSurface.w)*localSkin;
          diffuseColor.rgb*=mix(vec3(1.0),vec3(1.08,.83,.80),redness*.55);
          diffuseColor.rgb*=mix(vec3(1.0),vec3(.78,.67,.55),uEffectPigment*.55);
        }
        #include <alphamap_fragment>
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+uReferenceAge*.035
          +uEffectActive.x*(.045-.075*uEffectSurface.x),.30,.90);
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', `
        vec3 effectDx=dFdx(-vViewPosition),effectDy=dFdy(-vViewPosition);
        vec3 effectR1=cross(effectDy,normal),effectR2=cross(normal,effectDx);
        float effectDet=dot(effectDx,effectR1);
        vec3 effectGrad=dFdx(effectHeight)*effectR1+dFdy(effectHeight)*effectR2;
        if(abs(effectDet)>0.000000000001)
          normal=normalize(abs(effectDet)*normal-sign(effectDet)*effectGrad);
        #include <clearcoat_normal_fragment_begin>
      `);
    };
    material.customProgramCacheKey = () => key + '-sourced-body-surfaces-v1';
    material.needsUpdate = true;
  }
}

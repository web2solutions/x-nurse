import * as THREE from 'three';
import { SKIN_CALIBRATION } from './skin-calibration.mjs';

/** Project the generated facial reference onto the articulated, deforming native surface. */
export class FacialIdentityProjection {
  constructor(model, texture) {
    this.texture = texture;
    model.userData.actorTexture = texture;
    this.anchors = [[.790, 1245], [.807, 1112], [.818, 1010], [.825, 876], [.837, 770], [.843, 720], [.8643, 525], [.880, 435], [.900, 260], [.920, 100], [.934, 15]];
    const lookup = new Float32Array(512 * 4);
    for (let i = 0; i < 512; i += 1) lookup[i * 4] = 1 - this.imageY(.790 + i / 511 * .144) / texture.image.height;
    const uvLookup = new THREE.DataTexture(lookup, 512, 1, THREE.RGBAFormat, THREE.FloatType);
    uvLookup.minFilter = THREE.NearestFilter; uvLookup.magFilter = THREE.NearestFilter; uvLookup.needsUpdate = true;
    const tone = this.calibration();
    model.userData.facialProjection = { reference: 'Generated frontal identity reference', tone: tone.toArray(), textureWidth: texture.image.width, textureHeight: texture.image.height };
    model.traverse(mesh => {
      if (mesh.isSkinnedMesh && mesh.material.name === 'HumanHead') this.installSurface(mesh, uvLookup, tone);
    });
    model.traverse(mesh => {
      if (/^Native(Left|Right)CornealSurface$/.test(mesh.name)) this.installEye(mesh, model);
    });
  }

  imageY(y) {
    const points = this.anchors;
    let index = points.findIndex((point, i) => i < points.length - 1 && y >= point[0] && y <= points[i + 1][0]);
    if (index < 0) index = y < points[0][0] ? 0 : points.length - 2;
    const [x0, y0] = points[index], [x1, y1] = points[index + 1], width = x1 - x0;
    const previous = points[Math.max(0, index - 1)], next = points[Math.min(points.length - 1, index + 2)];
    const m0 = (y1 - previous[1]) / (x1 - previous[0]), m1 = (next[1] - y0) / (next[0] - x0);
    const t = THREE.MathUtils.clamp((y - x0) / width, 0, 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * width * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * width * m1;
  }

  uv(point) { return [(634 + point.x * 7680) / this.texture.image.width, 1 - this.imageY(point.y) / this.texture.image.height]; }

  calibration() {
    const canvas = document.createElement('canvas'), image = this.texture.image;
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Facial reference calibration requires a readable canvas.');
    context.drawImage(image, 0, 0);
    const values = [[630, 350], [440, 680], [825, 680]].map(([x, y]) => Array.from(context.getImageData(x - 8, y - 8, 16, 16).data));
    const mean = [0, 0, 0]; let samples = 0;
    for (const pixels of values) for (let at = 0; at < pixels.length; at += 4) {
      for (let k = 0; k < 3; k += 1) { const v = pixels[at + k] / 255; mean[k] += v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }
      samples += 1;
    }
    return new THREE.Vector3(...mean.map((value, k) => THREE.MathUtils.clamp(SKIN_CALIBRATION.body[k] / (value / samples), .70, 1.25)));
  }

  installSurface(mesh, lookup, tone) {
    const material = mesh.material, previous = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
      previous.call(material, shader);
      shader.uniforms.uActorTexture = { value: this.texture }; shader.uniforms.uActorTone = { value: tone }; shader.uniforms.uActorLookup = { value: lookup };
      shader.uniforms.uActorSkinTone = { value: new THREE.Vector3(...SKIN_CALIBRATION.body) };
      shader.vertexShader = `uniform sampler2D uActorLookup;varying vec2 vActorUv;varying vec3 vActorCanonical;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float lookupPosition=clamp((position.y-.790)/.144,0.0,1.0)*511.0;
        int row=int(floor(lookupPosition));float actorV=mix(texelFetch(uActorLookup,ivec2(row,0),0).r,texelFetch(uActorLookup,ivec2(min(511,row+1),0),0).r,fract(lookupPosition));
        vActorUv=vec2((634.0+position.x*7680.0)/${this.texture.image.width.toFixed(1)},actorV);vActorCanonical=position;
      `);
      shader.fragmentShader = 'uniform sampler2D uActorTexture;uniform vec3 uActorTone;uniform vec3 uActorSkinTone;varying vec2 vActorUv;varying vec3 vActorCanonical;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
        vec3 actorPigment=texture2D(uActorTexture,vActorUv).rgb*uActorTone;
        float actorFront=smoothstep(.002,.032,vActorCanonical.z);
        float actorEdge=1.0-smoothstep(.032,.055,abs(vActorCanonical.x));
        float actorVertical=smoothstep(.803,.817,vActorCanonical.y);
        float scalpSkin=smoothstep(.025,.090,actorPigment.r-actorPigment.b);
        float actorMask=actorFront*actorEdge*actorVertical*mix(1.0,scalpSkin,smoothstep(.887,.907,vActorCanonical.y));
        vec2 skinTileA=vec2(.40,.20)+fract(vec2(vActorCanonical.z*184.0+vActorCanonical.x*56.0,vActorCanonical.y*168.0))*vec2(.07,.09);
        vec2 skinTileB=vec2(.58,.46)+fract(vec2(vActorCanonical.x*232.0+vActorCanonical.y*40.0,vActorCanonical.z*216.0))*vec2(.05,.07);
        skinTileA.y=1.0-skinTileA.y;skinTileB.y=1.0-skinTileB.y;
        vec3 poreA=texture2D(uActorTexture,skinTileA).rgb/max(vec3(.025),texture2D(uActorTexture,skinTileA,5.0).rgb);
        vec3 poreB=texture2D(uActorTexture,skinTileB).rgb/max(vec3(.025),texture2D(uActorTexture,skinTileB,5.0).rgb);
        vec3 sideSkin=uActorSkinTone*mix(vec3(1.0),clamp(mix(poreA,poreB,.35),vec3(.94),vec3(1.06)),.45);
        actorPigment=mix(actorPigment,sideSkin,smoothstep(.884,.908,vActorCanonical.y));
        float earWarm=smoothstep(.045,.052,abs(vActorCanonical.x))*smoothstep(.830,.844,vActorCanonical.y)*(1.0-smoothstep(.875,.885,vActorCanonical.y));
        sideSkin*=mix(vec3(1.0),vec3(1.025,.98,.97),earWarm);
        diffuseColor.rgb=mix(diffuseColor.rgb,sideSkin,smoothstep(.792,.815,vActorCanonical.y)*.92);
        diffuseColor.rgb=mix(diffuseColor.rgb,actorPigment,actorMask*.98);
        #include <alphamap_fragment>
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', 'normal=normalize(mix(normal,nonPerturbedNormal,(1.0-actorMask)*.70));\n#include <clearcoat_normal_fragment_begin>');
    };
    material.customProgramCacheKey = () => key + '-generated-facial-identity-projection-v1'; material.needsUpdate = true;
  }

  installEye(lens, model) {
    let skin;
    model.traverse(node => { if (node.isSkinnedMesh && node.material.name === 'HumanHead') skin = node; });
    const index = skin.skeleton.bones.indexOf(lens.parent);
    const canonical = skin.skeleton.boneInverses[index].clone().multiply(skin.bindMatrix).invert();
    const positions = lens.geometry.attributes.position, uv = lens.geometry.attributes.uv;
    for (let i = 0; i < positions.count; i += 1) {
      const point = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(canonical), value = this.uv(point);
      uv.setXY(i, value[0], value[1]);
    }
    uv.needsUpdate = true; lens.material.map = this.texture;
    lens.material.roughness = .20; lens.material.clearcoat = .45; lens.material.specularIntensity = .40;
    lens.material.onBeforeCompile = () => {};
    lens.material.customProgramCacheKey = () => 'generated-reference-native-iris-v1'; lens.material.needsUpdate = true;
  }
}

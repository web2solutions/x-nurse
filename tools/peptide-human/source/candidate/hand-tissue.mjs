import * as THREE from 'three';

/** Palmar tissue follows grip, with its position and normal corrected together. */
export class HandTissueCorrection {
  constructor(model, grip) {
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh || mesh.material.name !== 'HandSkin') return;
      const names = mesh.skeleton.bones.map(bone => bone.name.replace(/^mixamorig[:_]?/i, ''));
      const point = name => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[names.indexOf(name)].clone().invert());
      const frames = new Map(['Left', 'Right'].map(side => {
        const wrist = point(`${side}Hand`), forward = point(`${side}HandMiddle1`).sub(wrist).normalize();
        const across = point(`${side}HandIndex1`).sub(point(`${side}HandPinky1`)).projectOnPlane(forward).normalize();
        return [side, { wrist, forward, across, normal: forward.clone().cross(across).multiplyScalar(side === 'Left' ? 1 : -1).normalize() }];
      }));
      const geometry = mesh.geometry, positions = geometry.attributes.position;
      const normal = [], gradient = [], data = [], pads = [];
      for (let i = 0; i < positions.count; i += 1) {
        const p = new THREE.Vector3().fromBufferAttribute(positions, i), side = p.x > 0 ? 'Left' : 'Right', frame = frames.get(side);
        const mask = value => {
          const delta = value.clone().sub(frame.wrist), along = delta.dot(frame.forward), across = delta.dot(frame.across), depth = delta.dot(frame.normal);
          const first = THREE.MathUtils.smoothstep(along, .008, .026), last = 1 - THREE.MathUtils.smoothstep(along, .043, .058);
          const palmar = THREE.MathUtils.smoothstep(depth, -.001, .004);
          const envelope = Math.exp(-Math.pow((along - .040) / .025, 2) - Math.pow((across + .003) / .025, 2));
          return .0012 * first * last * palmar * envelope;
        };
        const epsilon = .00001, derivatives = [0, 1, 2].map(axis => {
          const offset = new THREE.Vector3().setComponent(axis, epsilon);
          return (mask(p.clone().add(offset)) - mask(p.clone().sub(offset))) / (2 * epsilon);
        });
        const pad = mask(p); pads.push(pad); data.push(pad, side === 'Left' ? 0 : 1);
        normal.push(...frame.normal.toArray()); gradient.push(...derivatives);
      }
      geometry.setAttribute('_palmar_data', new THREE.Float32BufferAttribute(data, 2));
      geometry.setAttribute('_palmar_frame', new THREE.Float32BufferAttribute(normal, 3));
      geometry.setAttribute('_palmar_gradient', new THREE.Float32BufferAttribute(gradient, 3));
      const material = mesh.material, previous = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.onBeforeCompile = shader => {
        previous.call(material, shader); shader.uniforms.uPalmarGrip = grip;
        shader.vertexShader = 'attribute vec2 _palmar_data;attribute vec3 _palmar_frame;attribute vec3 _palmar_gradient;uniform vec2 uPalmarGrip;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n float palmarGrip=mix(uPalmarGrip.x,uPalmarGrip.y,_palmar_data.y);transformed+=_palmar_frame*_palmar_data.x*palmarGrip;');
        shader.vertexShader = shader.vertexShader.replace('#include <skinnormal_vertex>', `
          float palmarNormalGrip=mix(uPalmarGrip.x,uPalmarGrip.y,_palmar_data.y);
          vec3 palmarGradient=_palmar_gradient*palmarNormalGrip;
          objectNormal=normalize(objectNormal-palmarGradient*dot(objectNormal,_palmar_frame)/max(.25,1.0+dot(palmarGradient,_palmar_frame)));
          #include <skinnormal_vertex>
        `);
      };
      material.customProgramCacheKey = () => key + '-pose-space-palmar-tissue-v1'; material.needsUpdate = true;
      model.userData.handTissueCorrection = { maximumDisplacement: Math.max(...pads), vertices: pads.filter(value => value > .000001).length, positionsAndNormals: true };
    });
  }
}

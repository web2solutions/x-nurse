import * as THREE from 'three';

/** Fits the corrected hand surface without using a stale animated bounding sphere. */
export class HandCamera {
  constructor(model) {
    this.model = model;
    this.hands = new Map();
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh || mesh.material.name !== 'HandSkin') return;
      mesh.frustumCulled = false;
      const joints = mesh.geometry.attributes.skinIndex;
      const weights = mesh.geometry.attributes.skinWeight;
      const referenced = new Set(mesh.geometry.index.array);
      for (const side of ['Left', 'Right']) {
        const bones = mesh.skeleton.bones;
        const selected = new Set(bones.flatMap((bone, index) => bone.name.includes(`${side}Hand`) ? [index] : []));
        const indices = [...referenced].filter(index => {
          let influence = 0;
          for (let column = 0; column < 4; column += 1) {
            if (selected.has(joints.getComponent(index, column))) influence += weights.getComponent(index, column);
          }
          return influence >= .65;
        });
        const stride = Math.max(1, Math.ceil(indices.length / 256));
        const samples = indices.filter((_index, position) => position % stride === 0);
        this.hands.set(side, {
          mesh, samples, points: samples.map(() => new THREE.Vector3()),
          bones: new Map(bones.map(bone => [bone.name.replace(/^mixamorig[:_]?/i, ''), bone])),
        });
      }
    });
  }

  frame(side, aspect, angle = 'front') {
    const hand = this.hands.get(side);
    if (!hand?.samples.length) throw new Error(`Hand camera surface is missing: ${side}`);
    this.model.updateMatrixWorld(true);
    hand.mesh.skeleton.update();
    hand.samples.forEach((index, sample) => {
      hand.mesh.getVertexPosition(index, hand.points[sample]);
      hand.mesh.localToWorld(hand.points[sample]);
    });
    const bonePoint = name => hand.bones.get(`${side}Hand${name}`).getWorldPosition(new THREE.Vector3());
    const wrist = bonePoint('');
    const along = bonePoint('Middle1').sub(wrist).normalize();
    const acrossDirection = bonePoint('Index1').sub(bonePoint('Pinky1')).projectOnPlane(along).normalize();
    const palmDirection = along.cross(acrossDirection).multiplyScalar(side === 'Left' ? 1 : -1).normalize();
    const direction = angle === 'back' ? palmDirection.clone()
      : angle === 'side' ? acrossDirection.clone() : palmDirection.clone().negate();
    const spherical = new THREE.Spherical().setFromVector3(direction);
    spherical.phi = THREE.MathUtils.clamp(spherical.phi, .01, Math.PI * .78);
    direction.setFromSpherical(spherical).normalize();
    const box = new THREE.Box3().setFromPoints(hand.points).expandByScalar(.008);
    const center = box.getCenter(new THREE.Vector3());
    const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right).normalize();
    const tangent = Math.tan(THREE.MathUtils.degToRad(15));
    let distance = .30;
    const corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const point = new THREE.Vector3(x, y, z);
      const offset = point.clone().sub(center);
      distance = Math.max(distance, offset.dot(direction) + 1.15 * Math.max(
        Math.abs(offset.dot(right)) / (tangent * aspect), Math.abs(offset.dot(up)) / tangent,
      ));
      corners.push(point);
    }
    hand.corners = corners;
    return { center, distance, direction, palmDirection, acrossDirection };
  }

  renderedBounds(side, camera) {
    const hand = this.hands.get(side);
    if (!hand?.corners) return null;
    camera.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromPoints(hand.corners.map(point => point.clone().project(camera)));
    return {
      side, samples: hand.samples.length,
      bounds: { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y },
      fits: box.min.x >= -1 && box.max.x <= 1 && box.min.y >= -1 && box.max.y <= 1,
    };
  }
}

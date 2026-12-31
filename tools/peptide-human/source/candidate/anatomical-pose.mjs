import * as THREE from 'three';

/** Source-relative pose corrections, composition-aware contact and anatomical hand flexion. */
export class AnatomicalPoseCorrection {
  constructor(model, clip, composition, canvas) {
    this.model = model; this.composition = composition; this.canvas = canvas;
    this.handTissue = { value: new THREE.Vector2() };
    this.bones = new Map(); this.bind = new Map(); this.source = new Map();
    model.traverse(node => {
      if (node.isBone || /^mixamorig/i.test(node.name)) this.bones.set(node.name.replace(/^mixamorig[:_]?/i, ''), node);
      if (!node.isSkinnedMesh) return;
      this.skin ??= node;
      if (node.material.name === 'HumanSkin') this.body = node;
      node.skeleton.bones.forEach((bone, index) => this.bind.set(bone.name.replace(/^mixamorig[:_]?/i, ''), node.skeleton.boneInverses[index].clone().invert()));
    });
    for (const track of clip.tracks) if (track.name.endsWith('.quaternion')) this.source.set(track.name, track.createInterpolant(new Float32Array(4)));
    this.localBind = new Map();
    for (const [name, bone] of this.bones) {
      const matrix = this.bind.get(name), parent = this.bind.get(bone.parent?.name.replace(/^mixamorig[:_]?/i, ''));
      if (!matrix || !parent) continue;
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      parent.clone().invert().multiply(matrix).decompose(p, q, s);
      this.localBind.set(name, q);
    }
    this.changed = [...this.bones.keys()].filter(name => /^(Left|Right)(Arm|ForeArm|Hand)/.test(name));
    this.armTranslations = new Map(['Left', 'Right'].map(side => [side, this.bone(`${side}Arm`).position.clone()]));
    this.sectionVertices = [];
    this.referenceSections = Array.from({ length: 22 }, () => ({ x: .07, front: .025, back: -.045 }));
    const positions = this.body.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      if (positions.getY(i) <= .45 || positions.getY(i) >= .755 || Math.abs(positions.getX(i)) >= .13) continue;
      this.sectionVertices.push(i);
      const index = THREE.MathUtils.clamp(Math.floor((positions.getY(i) - .45) / .014), 0, 21), section = this.referenceSections[index];
      section.x = Math.max(section.x, Math.abs(positions.getX(i))); section.front = Math.max(section.front, positions.getZ(i)); section.back = Math.min(section.back, positions.getZ(i));
    }
  }

  bone(name) {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`Pose correction joint is missing: ${name}`);
    return bone;
  }
  point(name) { return this.bone(name).getWorldPosition(new THREE.Vector3()); }
  smooth(t, low, high) { return THREE.MathUtils.smoothstep(t, low, high); }
  envelope(t, a, b, c, d) { return this.smooth(t, a, b) * (1 - this.smooth(t, c, d)); }

  worldRotation(name, quaternion) {
    const bone = this.bone(name), parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parent.invert().multiply(quaternion)).normalize();
    bone.updateWorldMatrix(true, true);
  }

  aim(name, child, desired) {
    const axis = this.point(child).sub(this.point(name)).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(axis, desired.clone().normalize());
    this.worldRotation(name, rotation.multiply(this.bone(name).getWorldQuaternion(new THREE.Quaternion())));
  }

  solveArm(side, target, hint) {
    const a = `${side}Arm`, b = `${side}ForeArm`, c = `${side}Hand`;
    const origin = this.point(a), middle = this.point(b), end = this.point(c);
    const l1 = origin.distanceTo(middle), l2 = middle.distanceTo(end), line = target.clone().sub(origin);
    const distance = THREE.MathUtils.clamp(line.length(), Math.abs(l1 - l2) + .0001, (l1 + l2) * .994);
    const axis = line.normalize(), along = (l1 * l1 + distance * distance - l2 * l2) / (2 * distance);
    const bend = hint.clone().sub(origin).projectOnPlane(axis).normalize();
    const elbow = origin.clone().addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    this.aim(a, b, elbow.sub(origin)); this.aim(b, c, origin.addScaledVector(axis, distance).sub(this.point(b)));
  }

  updateSections() {
    const weights = this.body.morphTargetInfluences, signature = weights.map(value => value.toFixed(4)).join(',');
    if (signature === this.sectionSignature) return;
    this.sectionSignature = signature;
    this.sections = Array.from({ length: 22 }, () => ({ x: .07, front: .025, back: -.045 }));
    const p = this.body.geometry.attributes.position, fields = this.body.geometry.morphAttributes.position;
    for (const i of this.sectionVertices) {
      let x = p.getX(i), z = p.getZ(i);
      fields.forEach((field, k) => { x += field.getX(i) * weights[k]; z += field.getZ(i) * weights[k]; });
      const index = THREE.MathUtils.clamp(Math.floor((p.getY(i) - .45) / .014), 0, 21), section = this.sections[index];
      section.x = Math.max(section.x, Math.abs(x)); section.front = Math.max(section.front, z); section.back = Math.min(section.back, z);
    }
    if (!this.referenceSections) {
      this.referenceSections = this.sections.map(section => ({ ...section }));
    }
  }

  sectionAt(y) {
    const position = THREE.MathUtils.clamp((y - .45) / .014, 0, 21), low = Math.floor(position), high = Math.min(21, low + 1);
    const envelope = index => {
      const entries = this.sections.slice(Math.max(0, index - 1), Math.min(22, index + 2));
      return { x: Math.max(...entries.map(entry => entry.x)), front: Math.max(...entries.map(entry => entry.front)), back: Math.min(...entries.map(entry => entry.back)) };
    };
    const a = envelope(low), b = envelope(high), blend = this.smooth(position - low, 0, 1);
    return { x: THREE.MathUtils.lerp(a.x, b.x, blend), front: THREE.MathUtils.lerp(a.front, b.front, blend), back: THREE.MathUtils.lerp(a.back, b.back, blend) };
  }

  clearance(point, padding) {
    const result = point.clone();
    if (point.y < .46 || point.y > .75) return result;
    const section = this.sectionAt(point.y), width = section.x + padding;
    const front = section.front + padding, back = section.back - padding;
    const center = (front + back) / 2, depth = (front - back) / 2;
    const radius = Math.hypot(point.x / width, (point.z - center) / depth);
    if (radius >= 1) return result;
    const safe = Math.max(.01, radius);
    result.x /= safe; result.z = center + (point.z - center) / safe;
    return result;
  }

  correctArm(side, time, hips, inverse) {
    const sign = side === 'Left' ? 1 : -1;
    const upperArm = this.bone(`${side}Arm`), parent = upperArm.parent;
    upperArm.position.copy(this.armTranslations.get(side));
    const shift = THREE.MathUtils.clamp((this.sections[18].x - this.referenceSections[18].x) * .85, -.013, .030);
    const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(hips);
    const displacement = new THREE.Vector3(sign * shift, 0, 0).applyMatrix4(hips).sub(origin);
    const parentRotation = parent.getWorldQuaternion(new THREE.Quaternion()), parentScale = parent.getWorldScale(new THREE.Vector3());
    upperArm.position.add(displacement.applyQuaternion(parentRotation.invert()).divide(parentScale));
    this.model.updateMatrixWorld(true);
    const hand = this.bone(`${side}Hand`), sourceHand = hand.getWorldQuaternion(new THREE.Quaternion());
    const wrist = this.point(`${side}Hand`).applyMatrix4(inverse), elbow = this.point(`${side}ForeArm`).applyMatrix4(inverse);
    const contact = this.envelope(time, 8, 11, 15, 18), classic = side === 'Right' ? this.envelope(time, 24, 28, 32, 37) : 0;
    let target = this.clearance(wrist, .041);
    const hint = this.clearance(elbow, .030);
    if (contact > .001) {
      const fat = Math.max(0, this.body.morphTargetInfluences[1]), height = .590 + .070 * this.smooth(fat, 0, 1);
      const front = this.sectionAt(height).front;
      const hold = new THREE.Vector3(side === 'Left' ? .012 : -.026, height - (side === 'Right' ? .004 : 0), front + (side === 'Left' ? .041 : .033));
      target.lerp(hold, contact);
      hint.z += .045 * contact; hint.x += (side === 'Left' ? 1 : -1) * .025 * contact;
    }
    if (classic > .001) target = this.clearance(target, .038);
    if (target.distanceTo(wrist) > .00005 || contact > .001) this.solveArm(side, target.applyMatrix4(hips), hint.applyMatrix4(hips));
    this.worldRotation(`${side}Hand`, sourceHand);
    const forearm = this.bone(`${side}ForeArm`).getWorldQuaternion(new THREE.Quaternion());
    const neutral = forearm.clone().multiply(this.localBind.get(`${side}Hand`));
    const relative = neutral.clone().invert().multiply(sourceHand).normalize();
    const axis = this.bone(`${side}HandMiddle1`).position.clone().normalize();
    const projected = new THREE.Vector3(relative.x, relative.y, relative.z).projectOnVector(axis);
    const twist = new THREE.Quaternion(projected.x, projected.y, projected.z, relative.w).normalize();
    const swing = relative.clone().multiply(twist.clone().invert()).normalize();
    const angle = new THREE.Quaternion().angleTo(swing), maximum = THREE.MathUtils.degToRad(14);
    const constrained = new THREE.Quaternion().slerp(swing, angle > maximum ? maximum / angle : 1);
    this.worldRotation(`${side}Hand`, neutral.clone().multiply(constrained).multiply(twist));
    const twistWorld = neutral.clone().multiply(twist).multiply(neutral.clone().invert());
    const localTwist = forearm.clone().invert().multiply(twistWorld).multiply(forearm);
    this.bone(`${side}ForeArmTwist`).quaternion.identity().slerp(localTwist, .82);
    return { requestedWristSwing: THREE.MathUtils.radToDeg(angle), wristSwing: Math.min(14, THREE.MathUtils.radToDeg(angle)) };
  }

  handFrame(side) {
    const wrist = this.point(`${side}Hand`), middle = this.point(`${side}HandMiddle1`);
    const forward = middle.sub(wrist).normalize(), across = this.point(`${side}HandIndex1`).sub(this.point(`${side}HandPinky1`)).normalize();
    const palm = forward.clone().cross(across).multiplyScalar(side === 'Left' ? 1 : -1).normalize();
    return { forward, across, palm };
  }

  grip(time, side) {
    const raised = this.envelope(time, 2, 5, 32, 38);
    const classic = this.envelope(time, 24, 28, 32, 38);
    return THREE.MathUtils.clamp(.10 + .90 * raised - (side === 'Right' ? .65 * classic : 0), .08, 1);
  }

  fingers(side, grip) {
    this.handTissue.value[side === 'Left' ? 'x' : 'y'] = this.smooth(grip, .4, .95);
    for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (const segment of [1, 2, 3]) {
      const name = `${side}Hand${finger}${segment}`;
      this.bone(name).quaternion.copy(this.localBind.get(name));
    }
    this.bone(`${side}Hand`).updateWorldMatrix(true, true);
    const frame = this.handFrame(side), angles = [85, 185, 250];
    for (const [fingerIndex, finger] of ['Index', 'Middle', 'Ring', 'Pinky'].entries()) {
      const base = `${side}Hand${finger}`, forward = this.point(`${base}2`).sub(this.point(`${base}1`)).projectOnPlane(frame.palm).normalize();
      for (let segment = 1; segment <= 3; segment += 1) {
        const radians = THREE.MathUtils.degToRad((angles[segment - 1] + fingerIndex * 1.2) * grip);
        const direction = forward.clone().multiplyScalar(Math.cos(radians)).addScaledVector(frame.palm, Math.sin(radians));
        this.aim(`${base}${segment}`, `${base}${segment + 1}`, direction);
      }
    }
    this.thumb(side, grip, frame);
  }

  thumb(side, grip, frame) {
    const spread = this.envelope(grip, .18, .42, .68, .94);
    if (spread > .0001) {
      const axis = this.point(`${side}HandThumb2`).sub(this.point(`${side}HandThumb1`)).normalize();
      this.aim(`${side}HandThumb1`, `${side}HandThumb2`, axis.addScaledVector(frame.across, .65 * spread));
    }
    if (grip <= .55) return;
    const openThumb = [1, 2, 3].map(segment => this.bone(`${side}HandThumb${segment}`).quaternion.clone());
    const base = `${side}HandThumb`, handScale = this.point(`${side}HandMiddle1`).distanceTo(this.point(`${side}Hand`)) / .054;
    const indexContact = this.point(`${side}HandIndex1`).lerp(this.point(`${side}HandIndex2`), .85);
    const middleContact = this.point(`${side}HandMiddle1`).lerp(this.point(`${side}HandMiddle2`), .85);
    const target = indexContact.lerp(middleContact, .32).addScaledVector(frame.palm, .004 * handScale);
    const root = this.point(`${base}1`), currentMcp = this.point(`${base}2`);
    const bindPad = frame.palm.clone().applyQuaternion(this.bone(`${base}1`).getWorldQuaternion(new THREE.Quaternion()).invert());
    const sourceCmc = currentMcp.clone().sub(root).normalize();
    const radius = currentMcp.distanceTo(root), proximalLength = this.point(`${base}2`).distanceTo(this.point(`${base}3`)), distalLength = this.point(`${base}3`).distanceTo(this.point(`${base}4`));
    const reach = Math.sqrt(proximalLength * proximalLength + distalLength * distalLength + 2 * proximalLength * distalLength * Math.cos(THREE.MathUtils.degToRad(60)));
    const rootLine = target.clone().sub(root), rootDistance = rootLine.length(), rootAxis = rootLine.normalize();
    const cmcAlong = (radius * radius - reach * reach + rootDistance * rootDistance) / Math.max(.00001, 2 * rootDistance);
    const cmcPole = currentMcp.clone().sub(root).projectOnPlane(rootAxis).normalize();
    const desiredCmc = rootAxis.clone().multiplyScalar(THREE.MathUtils.clamp(cmcAlong, -radius * .98, radius * .98)).addScaledVector(cmcPole, Math.sqrt(Math.max(0, radius * radius - cmcAlong * cmcAlong))).normalize();
    const opposition = new THREE.Quaternion().setFromUnitVectors(sourceCmc, desiredCmc);
    const maxCmc = THREE.MathUtils.degToRad(55), angle = new THREE.Quaternion().angleTo(opposition);
    const limited = new THREE.Quaternion().slerp(opposition, Math.min(1, maxCmc / Math.max(.0001, angle)) * grip);
    this.aim(`${base}1`, `${base}2`, sourceCmc.applyQuaternion(limited));
    const cmcAxis = this.point(`${base}2`).sub(root).normalize();
    const currentPad = bindPad.applyQuaternion(this.bone(`${base}1`).getWorldQuaternion(new THREE.Quaternion())).projectOnPlane(cmcAxis).normalize();
    const desiredPad = frame.palm.clone().negate().projectOnPlane(cmcAxis).normalize();
    const roll = Math.atan2(cmcAxis.dot(currentPad.clone().cross(desiredPad)), currentPad.dot(desiredPad));
    const boundedRoll = THREE.MathUtils.clamp(roll, -Math.PI * .25, Math.PI * .25) * grip;
    this.worldRotation(`${base}1`, new THREE.Quaternion().setFromAxisAngle(cmcAxis, boundedRoll).multiply(this.bone(`${base}1`).getWorldQuaternion(new THREE.Quaternion())));
    const mcp = this.point(`${base}2`), ip = this.point(`${base}3`), tip = this.point(`${base}4`);
    const l1 = mcp.distanceTo(ip), l2 = ip.distanceTo(tip), direction = target.clone().sub(mcp).normalize();
    const minDistance = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(THREE.MathUtils.degToRad(65)));
    const distance = THREE.MathUtils.clamp(target.distanceTo(mcp), minDistance, (l1 + l2) * .985);
    const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
    const pole = frame.palm.clone().projectOnPlane(direction).normalize();
    const knuckle = mcp.clone().addScaledVector(direction, along).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    this.aim(`${base}2`, `${base}3`, knuckle.sub(mcp));
    this.aim(`${base}3`, `${base}4`, mcp.addScaledVector(direction, distance).sub(this.point(`${base}3`)));
    const strength = this.smooth(grip, .55, .95);
    for (const segment of [1, 2, 3]) {
      const name = `${base}${segment}`, bone = this.bone(name);
      bone.quaternion.copy(openThumb[segment - 1].clone().slerp(bone.quaternion, strength));
    }
    this.bone(`${side}Hand`).updateWorldMatrix(true, true);
  }

  update(time) {
    const signature = `${time}:${this.body.morphTargetInfluences.slice(0, 4).join(',')}`;
    if (signature === this.previousSignature && this.previousTransforms && this.changed.every((name, i) => this.bone(name).quaternion.equals(this.previousTransforms[i].q) && this.bone(name).position.equals(this.previousTransforms[i].p))) return;
    for (const name of this.changed) {
      const bone = this.bone(name), source = this.source.get(`${bone.name}.quaternion`);
      if (source) bone.quaternion.fromArray(source.evaluate(time));
      if (name.endsWith('Twist')) bone.quaternion.identity();
    }
    this.model.updateMatrixWorld(true); this.updateSections();
    const hips = this.bone('Hips').matrixWorld.clone().multiply(this.bind.get('Hips').clone().invert());
    const inverse = hips.clone().invert(), result = {};
    for (const side of ['Left', 'Right']) {
      result[side] = this.correctArm(side, time, hips, inverse);
      this.fingers(side, this.grip(time, side));
    }
    this.model.updateMatrixWorld(true);
    this.canvas.dataset.anatomicalCorrection = JSON.stringify(result);
    this.previousSignature = signature;
    this.previousTransforms = this.changed.map(name => ({ p: this.bone(name).position.clone(), q: this.bone(name).quaternion.clone() }));
  }
}

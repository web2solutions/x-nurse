import * as THREE from 'three';
import type MolecularStructure from '../../molecular-structure';

export type MolecularSelection = { kind: 'atom' | 'bond'; id: number } | null;
export type MolecularDisplay = {
  style: 'both' | 'atoms' | 'bonds'; hydrogen: boolean; labels: boolean; motion: boolean;
  selection: MolecularSelection; measured: number[];
};

const colors: Record<string, string> = {
  C: '#94a3b8', H: '#f1f5f9', N: '#4265f9', O: '#f43f5e', S: '#facc15',
  P: '#fb923c', Cu: '#d49467', F: '#34d399', Cl: '#34d399',
};

/** One sphere for every visible atom. A mesh per atom stalls a published protein. */
export function atomMesh(
  visible: MolecularStructure['atoms'],
  center: THREE.Vector3,
  display: MolecularDisplay,
  round = 16,
): THREE.InstancedMesh {
  const geometry = new THREE.SphereGeometry(1, round, Math.round(round * 0.75));
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff', metalness: 0.12, roughness: 0.3,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, visible.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const grow = display.style === 'atoms' ? 1.8 : 1;
  const ids = visible.map((atom, index) => {
    const selected = (display.selection?.kind === 'atom' && display.selection.id === atom.id)
      || display.measured.includes(atom.id);
    const radius = (atom.element === 'H' ? 0.2 : 0.36) * grow;
    dummy.position.set(atom.x, atom.y, atom.z).sub(center);
    dummy.scale.setScalar(radius);
    dummy.quaternion.identity();
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    color.set(selected ? '#38bdf8' : colors[atom.element] ?? '#c084fc');
    mesh.setColorAt(index, color);
    return atom.id;
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData = { kind: 'atom', ids };
  return mesh;
}

/** One cylinder mesh for every stick. Aromatic order keeps a dashed line beside it. */
export function bondMeshes(
  model: MolecularStructure,
  center: THREE.Vector3,
  display: MolecularDisplay,
  present: Set<number>,
): THREE.Object3D[] {
  const meshes: THREE.Object3D[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();
  const sticks: { id: number; matrix: THREE.Matrix4; selected: boolean }[] = [];
  model.bonds.forEach((bond) => {
    if (!present.has(bond.from) || !present.has(bond.to)) return;
    const a = model.atoms[bond.from - 1];
    const b = model.atoms[bond.to - 1];
    if (!a || !b) return;
    const start = new THREE.Vector3(a.x, a.y, a.z).sub(center);
    const end = new THREE.Vector3(b.x, b.y, b.z).sub(center);
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (length < 0.0001) return;
    const unit = direction.clone().normalize();
    const selected = display.selection?.kind === 'bond' && display.selection.id === bond.id;
    const count = bond.order === 4 ? 1 : bond.order;
    const axis = Math.abs(unit.z) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const perpendicular = unit.clone().cross(axis).normalize();
    for (let index = 0; index < count; index += 1) {
      dummy.position.copy(start).add(end).multiplyScalar(0.5)
        .addScaledVector(perpendicular, (index - (count - 1) / 2) * 0.22);
      dummy.quaternion.setFromUnitVectors(up, unit);
      dummy.scale.set(1, length, 1);
      dummy.updateMatrix();
      sticks.push({ id: bond.id, matrix: dummy.matrix.clone(), selected });
    }
    if (bond.order !== 4) return;
    const dashed = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      start.clone().addScaledVector(perpendicular, 0.22),
      end.clone().addScaledVector(perpendicular, 0.22),
    ]), new THREE.LineDashedMaterial({
      color: selected ? '#38bdf8' : '#a5b4cc', dashSize: 0.18, gapSize: 0.12,
    }));
    dashed.computeLineDistances();
    dashed.userData = { kind: 'bond', id: bond.id };
    meshes.push(dashed);
  });
  if (!sticks.length) return meshes;
  const geometry = new THREE.CylinderGeometry(0.095, 0.095, 1, 8);
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const mesh = new THREE.InstancedMesh(geometry, material, sticks.length);
  const color = new THREE.Color();
  const ids = sticks.map((stick, index) => {
    mesh.setMatrixAt(index, stick.matrix);
    color.set(stick.selected ? '#38bdf8' : '#a5b4cc');
    mesh.setColorAt(index, color);
    return stick.id;
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData = { kind: 'bond', ids };
  meshes.push(mesh);
  return meshes;
}

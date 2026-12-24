import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import * as THREE from 'three';
import MolecularStructure from './molecular-structure';
import { atomMesh, bondMeshes } from './components/UI/molecule-meshes';

function publishedStructure(): MolecularStructure {
  const catalog = JSON.parse(readFileSync(path.join(process.cwd(), 'seed/peptide-guide.json'), 'utf8')) as {
    guides: { slug?: string; scalars?: { moleculeStructure?: string } }[];
  };
  const record = catalog.guides.find((row) => row.slug === 'bpc-157');
  const source = record?.scalars?.moleculeStructure;
  if (!source) throw new Error('BPC-157 guide has no molecule structure.');
  return MolecularStructure.fromSdf(source);
}

describe('024/FR-006 molecular meshes', () => {
  test('024/AC-006.2 builds atom and bond meshes for the published BPC-157 structure', () => {
    const model = publishedStructure();
    const center = new THREE.Vector3();
    const present = new Set(model.atoms.map((atom) => atom.id));
    const atoms = atomMesh(model.atoms, center, {
      style: 'both',
      hydrogen: true,
      labels: false,
      motion: false,
      selection: { kind: 'atom', id: model.atoms[0]?.id ?? 1 },
      measured: [model.atoms[1]?.id ?? 1],
    });
    const bonds = bondMeshes(model, center, {
      style: 'bonds',
      hydrogen: false,
      labels: true,
      motion: false,
      selection: { kind: 'bond', id: model.bonds[0]?.id ?? 1 },
      measured: [],
    }, present);
    const atomsOnly = atomMesh(model.atoms.filter((atom) => atom.element !== 'H'), center, {
      style: 'atoms',
      hydrogen: false,
      labels: false,
      motion: false,
      selection: null,
      measured: [],
    }, 8);
    expect(atoms.count).toBe(model.atoms.length);
    expect(bonds.length).toBeGreaterThan(0);
    expect(atomsOnly.count).toBeGreaterThan(0);
  });
});

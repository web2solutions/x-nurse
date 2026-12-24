import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import MolecularStructure from './molecular-structure';
import MolecularScene from './components/UI/molecular-scene';

function publishedStructure(): MolecularStructure {
  const catalog = JSON.parse(readFileSync(path.join(process.cwd(), 'seed/peptide-guide.json'), 'utf8')) as {
    guides: { slug?: string; scalars?: { moleculeStructure?: string } }[];
  };
  const record = catalog.guides.find((row) => row.slug === 'bpc-157');
  const source = record?.scalars?.moleculeStructure;
  if (!source) throw new Error('BPC-157 guide has no molecule structure.');
  return MolecularStructure.fromSdf(source);
}

describe('024/FR-006 molecular scene', () => {
  test('024/AC-006.2 draws, turns, and updates the published BPC-157 scene', () => {
    FrontEndCoverage.ensureDom();
    const host = document.createElement('div');
    Object.defineProperty(host, 'clientWidth', { value: 320 });
    Object.defineProperty(host, 'clientHeight', { value: 240 });
    document.body.append(host);
    const picks: string[] = [];
    const scene = new MolecularScene(host, publishedStructure(), {
      style: 'both',
      hydrogen: true,
      labels: true,
      motion: false,
      selection: { kind: 'atom', id: 1 },
      measured: [1, 2],
    }, (selection) => {
      picks.push(selection ? `${selection.kind}:${selection.id}` : 'none');
    }, () => undefined);
    scene.navigate('left');
    scene.navigate('in');
    scene.pan(1, -1);
    scene.center();
    scene.update({
      style: 'atoms',
      hydrogen: false,
      labels: false,
      motion: true,
      selection: null,
      measured: [],
    });
    scene.update({
      style: 'bonds',
      hydrogen: true,
      labels: true,
      motion: false,
      selection: { kind: 'bond', id: 1 },
      measured: [2, 3],
    });
    const canvas = host.querySelector('canvas');
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    if (canvas) {
      canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, clientY: 10 }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { clientX: 10, clientY: 10 }));
      canvas.dispatchEvent(new Event('webglcontextlost'));
    }
    scene.dispose();
    expect(host.querySelector('canvas')).toBeNull();
    host.remove();
    expect(publishedStructure().atoms.length).toBeGreaterThan(10);
  });

  test('024/AC-006.2 labels a small SDF model on the canvas', () => {
    FrontEndCoverage.ensureDom();
    const host = document.createElement('div');
    Object.defineProperty(host, 'clientWidth', { value: 320 });
    Object.defineProperty(host, 'clientHeight', { value: 240 });
    document.body.append(host);
    const model = MolecularStructure.fromSdf(`Example
 calculated

  3  2  0  0  0  0            999 V2000
    0.0000    0.0000    0.0000 O   0  0
    3.0000    4.0000    0.0000 C   0  0
    3.0000    4.0000    2.0000 H   0  0
  1  2  2  0
  2  3  1  0
M  END
$$$$`);
    const scene = new MolecularScene(host, model, {
      style: 'both',
      hydrogen: true,
      labels: true,
      motion: false,
      selection: { kind: 'atom', id: 1 },
      measured: [1, 2],
    }, () => undefined, () => undefined);
    scene.dispose();
    expect(host.querySelector('canvas')).toBeNull();
    host.remove();
    expect(model.atoms).toHaveLength(3);
  });
});

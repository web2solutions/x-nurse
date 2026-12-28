import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import PackPiece, { labelLines } from './components/UI/scenes/pack-pieces';
import { PropArt } from './components/UI/scenes/prop-art';
import StageScene from './components/UI/scenes/stage-scene';
import { packCoil, type PackForm, type Prop } from './scene-layout';

// 005/FR-029, AC-029.10 (T-060): a peptide is drawn in the form it is published in.

const forms: PackForm[] = ['vial', 'liquid', 'pen', 'capsules', 'cream', 'spray'];
const pack = (form: PackForm, beads: string[] = []): Prop => ({
  kind: 'pack', color: '#34d399', form, label: ['CJC-1295 no DAC + Ipamorelin', '5 mg + 5 mg', 'Músculo e GH'], beads,
});

describe('the pack of a peptide (005/AC-029.10)', () => {
  test('breaks a long name into lines and keeps a short one whole', () => {
    expect(labelLines('BPC-157')).toEqual(['BPC-157']);
    expect(labelLines('CJC-1295 no DAC + Ipamorelin').length).toBeGreaterThan(1);
  });

  test('keeps a chain of any size inside its room', () => {
    [2, 9, 44, 191].forEach((count) => {
      const { places, size } = packCoil(count);
      expect(places).toHaveLength(count);
      expect(size).toBeGreaterThan(0);
      places.flat().forEach((at) => expect(Math.abs(at)).toBeLessThan(1.2));
    });
  });

  test('draws every form, flat and in 3D, and lets go of it', async () => {
    FrontEndCoverage.ensureDom();
    forms.forEach((form) => {
      const piece = new PackPiece(pack(form, ['#ff0000', '#00ff00', '#0000ff']) as Extract<Prop, { kind: 'pack' }>);
      piece.turn(2);
      expect(piece.object.children.length).toBe(2);
      piece.dispose();
      expect(renderToStaticMarkup(createElement('svg', null, createElement(PropArt, { prop: pack(form, ['#ff0000', '#00ff00']) }))))
        .toContain('5 mg');
    });
    const host = document.createElement('div');
    document.body.append(host);
    const figures = (one: Prop) => ({ kind: 'domains' as const, figures: [one] });
    const scene = new StageScene(host, figures(pack('vial', ['#ff0000', '#00ff00'])), 0, {
      onPick: () => undefined,
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
    });
    await FrontEndCoverage.pause(60);
    forms.forEach((form) => scene.show(figures(pack(form))));
    await FrontEndCoverage.pause(60);
    scene.dispose();
    expect(host.querySelector('canvas')).toBeNull();
    host.remove();
  });
});

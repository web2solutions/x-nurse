import { describe, expect, it } from 'bun:test';
import { AnatomyModel } from './anatomy-model';

describe('AnatomyModel', () => {
  it('clamps a build to [-1, 1]', () => {
    expect(AnatomyModel.build(3, -4)).toEqual({ fat: 1, muscle: -1 });
    expect(AnatomyModel.build()).toEqual({ fat: 0, muscle: 0 });
  });

  it('mirrors offsets around the centre line', () => {
    expect(AnatomyModel.mirror([[10, 5]], 1)).toEqual([[110, 5]]);
    expect(AnatomyModel.mirror([[10, 5]], -1)).toEqual([[90, 5]]);
  });

  it('draws a closed smooth path and refuses fewer than three points', () => {
    expect(AnatomyModel.path([[0, 0], [1, 1]])).toBe('');
    const d = AnatomyModel.path([[0, 0], [10, 0], [10, 10]]);
    expect(d.startsWith('M0.0 0.0C')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/C/gu)).toHaveLength(3);
  });

  it('widens the waist with fat and the shoulders with muscle', () => {
    const waist = (fat: number) => AnatomyModel.torsoHalf(AnatomyModel.build(fat, 0))[6]![0];
    const shoulder = (muscle: number) => (
      AnatomyModel.torsoHalf(AnatomyModel.build(0, muscle))[3]![0]
    );
    expect(waist(1)).toBeGreaterThan(waist(-1));
    expect(shoulder(1)).toBeGreaterThan(shoulder(-1));
    const offsets = AnatomyModel.torsoHalf(AnatomyModel.build(1, 1)).map(([dx]) => dx);
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(1);
  });

  it('keeps the figure inside its 200 x 240 box at the extremes', () => {
    [[-1, -1], [1, 1]].forEach(([fat, muscle]) => {
      const build = AnatomyModel.build(fat, muscle);
      const numbers = `${AnatomyModel.torso(build)} ${AnatomyModel.arm(build, 1)} ${AnatomyModel.arm(build, -1)}`
        .match(/-?\d+\.\d/gu)!.map(Number);
      expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...numbers)).toBeLessThanOrEqual(240);
    });
  });

  it('draws different landmarks for the front and the back', () => {
    const build = AnatomyModel.build();
    const front = AnatomyModel.contours('frente', build);
    const back = AnatomyModel.contours('costas', build);
    expect(front).toContain('M100 86V108');
    expect(back).toContain('M100 46V126');
    expect(front).not.toEqual(back);
  });

  it('fades the abdominal lines as fat rises', () => {
    expect(AnatomyModel.absOpacity(AnatomyModel.build(-1, 1))).toBe(0.5);
    expect(AnatomyModel.absOpacity(AnatomyModel.build(1, 0))).toBe(0);
  });

  it('maps a weight change onto a leaner after build', () => {
    expect(AnatomyModel.afterBuild(0)).toEqual({ fat: 0.6, muscle: 0 });
    expect(AnatomyModel.afterBuild(-10).fat).toBeCloseTo(0.1);
    expect(AnatomyModel.afterBuild(-60).fat).toBe(-1);
  });

  it('draws a needle at the stated angle', () => {
    const straight = AnatomyModel.needle(90, [100, 30], 40, 60);
    expect(straight.tip[0]).toBeCloseTo(100);
    expect(straight.tip[1]).toBe(70);
    expect(straight.tail[1]).toBe(-30);
    const shallow = AnatomyModel.needle(45, [100, 30], 40, 60);
    expect(shallow.tip[1]).toBeLessThan(straight.tip[1]);
    expect(AnatomyModel.needle(0, [0, 0], 10, 10).tip[1]).toBeGreaterThan(0);
  });

  it('maps a vial fill onto a liquid level', () => {
    expect(AnatomyModel.vialLevel(0)).toBe(128);
    expect(AnatomyModel.vialLevel(1)).toBe(62);
    expect(AnatomyModel.vialLevel(2)).toBe(62);
  });
});

/** Geometry for the guide's anatomical figure, skin section and vial art. Pure, so it is tested. */
export type Point = [number, number];
export type BodyView = 'frente' | 'costas';
/** Body build, both in [-1, 1]: 0 is an average adult, positive is more fat or more muscle. */
export type Build = { fat: number; muscle: number };
export type Needle = { tip: Point; tail: Point };

const CENTER = 100;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const f = (value: number) => value.toFixed(1);

export class AnatomyModel {
  /** Clamps a build so a figure never collapses or overflows its 200 x 240 box. */
  static build(fat = 0, muscle = 0): Build {
    return { fat: clamp(fat, -1, 1), muscle: clamp(muscle, -1, 1) };
  }

  /** Mirrors right-half offsets around the centre line; `side` 1 is the viewer's right. */
  static mirror(points: Point[], side: 1 | -1): Point[] {
    return points.map(([dx, y]) => [CENTER + side * dx, y]);
  }

  /** Smooth closed path through the points (Catmull-Rom as cubic Bezier). */
  static path(points: Point[]): string {
    const count = points.length;
    if (count < 3) return '';
    const at = (index: number) => points[(index + count) % count] as Point;
    const [x0, y0] = at(0);
    const curves = points.map((_, index) => {
      const [ax, ay] = at(index - 1);
      const [bx, by] = at(index);
      const [cx, cy] = at(index + 1);
      const [dx, dy] = at(index + 2);
      return `C${f(bx + (cx - ax) / 6)} ${f(by + (cy - ay) / 6)} ${f(cx - (dx - bx) / 6)} ${f(cy - (dy - by) / 6)} ${f(cx)} ${f(cy)}`;
    });
    return `M${f(x0)} ${f(y0)}${curves.join('')}Z`;
  }

  /** Right half of torso and leg: outer edge neck to foot, then the inner leg up to the crotch. */
  static torsoHalf({ fat, muscle }: Build): Point[] {
    return [
      [7, 38], [9, 46], [19 + muscle * 2, 50], [28 + muscle * 3, 55], [26 + muscle * 2, 67],
      [23 + muscle * 2 + fat * 3, 80], [19 + fat * 9, 101], [21 + fat * 9, 114],
      [24 + fat * 7, 128], [23 + fat * 6 + muscle * 2, 146], [20 + fat * 4 + muscle * 2, 166],
      [15 + fat * 2, 188], [15 + fat + muscle, 204], [10, 225], [12, 233], [4, 236], [3.5, 226],
      [3, 205], [3, 188], [Math.max(1, 3 - fat * 2), 166], [1.5, 148],
    ];
  }

  /** Torso and both legs as one outline. */
  static torso(build: Build): string {
    const half = AnatomyModel.torsoHalf(build);
    const right = AnatomyModel.mirror(half, 1);
    const left = AnatomyModel.mirror([...half].reverse(), -1);
    return AnatomyModel.path([...right, ...left]);
  }

  /** One arm, hanging beside the torso. */
  static arm({ fat, muscle }: Build, side: 1 | -1): string {
    return AnatomyModel.path(AnatomyModel.mirror([
      [28 + muscle * 3, 54], [37 + muscle * 3 + fat * 2, 66],
      [40 + muscle * 3 + fat * 3, 86],
      [42 + muscle + fat * 2, 110], [46 + fat * 0.5, 140], [48, 152], [50, 161], [47, 170],
      [43, 167],
      [41, 152], [38, 140], [35, 112], [33 - fat, 88], [31, 69],
    ], side));
  }

  /** Surface landmarks as thin lines: they read as anatomy without the detail of a real person. */
  static contours(view: BodyView, { fat, muscle }: Build): string[] {
    const both = (make: (side: 1 | -1) => string) => [make(1), make(-1)];
    const x = (side: 1 | -1, dx: number) => f(CENTER + side * dx);
    if (view === 'costas') {
      return [
        'M100 46V126',
        ...both((s) => `M${x(s, 9)} 58Q${x(s, 20 + muscle * 2)} 60 ${x(s, 22 + muscle * 2)} 80Q${x(s, 15)} 78 ${x(s, 9)} 70`),
        ...both((s) => `M${x(s, 2)} 140Q${x(s, 13 + fat * 3)} 150 ${x(s, 22 + fat * 3)} 141`),
        'M100 126V146',
        ...both((s) => `M${x(s, 7)} 196Q${x(s, 13 + muscle)} 207 ${x(s, 10)} 218`),
        ...both((s) => `M${x(s, 6)} 187H${x(s, 15)}`),
      ];
    }
    return [
      ...both((s) => `M${x(s, 4)} 50Q${x(s, 14)} 47 ${x(s, 25)} 53`),
      ...both((s) => `M${x(s, 2)} 82Q${x(s, 13)} ${f(90 + fat * 3)} ${x(s, 22 + muscle * 2)} 76`),
      'M100 86V108',
      ...both((s) => `M${x(s, 20 + fat * 4)} 124Q${x(s, 12)} 137 ${x(s, 3)} 146`),
      ...both((s) => `M${x(s, 17 + muscle)} 152Q${x(s, 13)} 170 ${x(s, 11)} 182`),
      ...both((s) => `M${x(s, 7)} 189Q${x(s, 10)} 184 ${x(s, 14)} 189`),
    ];
  }

  /** Abdominal segment lines fade as fat rises: they are visible only on a lean build. */
  static absOpacity({ fat, muscle }: Build): number {
    return Number(clamp(0.45 - fat * 0.6 + muscle * 0.15, 0, 0.5).toFixed(2));
  }

  /**
   * Maps a projected weight change (% of body weight, negative is loss) onto the build of an
   * illustrative "after" figure that starts from an above-average build.
   */
  static afterBuild(deltaPct: number, start: Build = { fat: 0.6, muscle: 0 }): Build {
    return AnatomyModel.build(start.fat + deltaPct / 20, start.muscle);
  }

  /** Needle in a skin section: the tip goes `depth` into the tissue at `angle` from the surface. */
  static needle(angle: number, entry: Point, depth: number, shaft: number): Needle {
    const rad = (clamp(angle, 5, 90) * Math.PI) / 180;
    const [ex, ey] = entry;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    return {
      tip: [Number((ex + dx * depth).toFixed(1)), Number((ey + dy * depth).toFixed(1))],
      tail: [Number((ex - dx * shaft).toFixed(1)), Number((ey - dy * shaft).toFixed(1))],
    };
  }

  /** Liquid height inside the vial art for a fill ratio in [0, 1]. */
  static vialLevel(fill: number, bottom = 128, top = 62): number {
    return Number((bottom - clamp(fill, 0, 1) * (bottom - top)).toFixed(1));
  }
}

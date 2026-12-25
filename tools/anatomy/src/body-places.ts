import type { AtlasPart, Mesh } from './mesh.ts';

export type Part = AtlasPart & { concept: string };
type Rule = {
  slug: string; name: string;
  /** The parts of the atlas whose middle is the place. */
  part: RegExp;
  /** The system that shows the organ; null for a place of the skin itself. */
  system: string | null;
  /**
   * How far the skin opens around the middle, in units of the scene. With null it stays closed, and
   * the organ is seen through the whole body, as in an X-ray.
   */
  reach: number | null;
};
export type BodyPlace = Omit<Rule, 'part'> & {
  x: number; y: number; z: number; concepts: string[];
};

/** The part of the atlas that each place of the body is measured on (023/FR-019). */
const rules: Rule[] = [
  {
    slug: 'couro-cabeludo-frontal', name: 'Couro cabeludo frontal', part: /^(frontal bone)$/iu, system: null, reach: null,
  },
  {
    slug: 'topo-da-cabeca', name: 'Topo da cabeça', part: /^(left parietal bone|right parietal bone)$/iu, system: null, reach: null,
  },
  {
    slug: 'hipofise', name: 'Hipófise', part: /^(pituitary gland)$/iu, system: 'endocrine', reach: null,
  },
  {
    slug: 'lobo-frontal', name: 'Lobo frontal', part: /^(left middle frontal gyrus)$/iu, system: 'nervous', reach: null,
  },
  {
    slug: 'laringe', name: 'Laringe', part: /^(thyroid cartilage)$/iu, system: 'respiratory', reach: 0.065,
  },
  {
    slug: 'carotida', name: 'Artéria carótida', part: /^(left common carotid artery)$/iu, system: 'cardiovascular', reach: 0.1,
  },
  {
    slug: 'ombro', name: 'Pele do ombro', part: /^(acromial part of left deltoid)$/iu, system: null, reach: null,
  },
  {
    slug: 'mama', name: 'Mama', part: /^(sternocostal part of right pectoralis major)$/iu, system: null, reach: null,
  },
  {
    slug: 'coracao', name: 'Coração', part: /^wall of ventricle$/iu, system: 'cardiovascular', reach: 0.145,
  },
  {
    slug: 'figado', name: 'Fígado', part: /lobe of liver$|hepatovenous segment/iu, system: 'digestive', reach: 0.19,
  },
  {
    slug: 'pancreas', name: 'Pâncreas', part: /^(pancreas)$/iu, system: 'digestive', reach: 0.16,
  },
  {
    slug: 'braco', name: 'Artéria braquial', part: /^(left brachial artery)$/iu, system: 'cardiovascular', reach: 0.075,
  },
  {
    slug: 'antebraco', name: 'Veia do antebraço', part: /^(right median antebrachial vein)$/iu, system: 'cardiovascular', reach: 0.075,
  },
  {
    slug: 'flanco', name: 'Flanco', part: /^(right external oblique)$/iu, system: null, reach: null,
  },
  {
    slug: 'vasos-pudendos', name: 'Vasos pudendos internos', part: /^(left internal pudendal vein)$/iu, system: 'cardiovascular', reach: 0.11,
  },
  {
    slug: 'prostata', name: 'Próstata', part: /^(prostate)$/iu, system: 'reproductive', reach: 0.11,
  },
  {
    slug: 'testiculo', name: 'Testículo', part: /^(left testis)$/iu, system: 'reproductive', reach: null,
  },
  {
    slug: 'epididimo', name: 'Epidídimo', part: /^(right epididymis)$/iu, system: 'reproductive', reach: null,
  },
  {
    slug: 'joelho', name: 'Tendão patelar', part: /^(left patella)$/iu, system: 'muscular', reach: 0.11,
  },
  {
    slug: 'panturrilha', name: 'Panturrilha', part: /^(medial head of right gastrocnemius|lateral head of right gastrocnemius)$/iu, system: 'muscular', reach: 0.13,
  },
  {
    slug: 'tornozelo', name: 'Tornozelo', part: /^(left talus)$/iu, system: null, reach: null,
  },
];

/** The front of the skin above one place, or null when the place is outside its outline. */
function front({ points, faces }: Mesh, x: number, y: number): number | null {
  let best: number | null = null;
  for (let at = 0; at < faces.length; at += 3) {
    const [a, b, c] = [faces[at]! * 3, faces[at + 1]! * 3, faces[at + 2]! * 3];
    const [ax, ay, bx, by, cx, cy] = [points[a]!, points[a + 1]!, points[b]!, points[b + 1]!,
      points[c]!, points[c + 1]!];
    const whole = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (whole !== 0) {
      const second = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / whole;
      const third = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / whole;
      if (second >= 0 && third >= 0 && second + third <= 1) {
        const z = points[a + 2]! * (1 - second - third) + points[b + 2]! * second
          + points[c + 2]! * third;
        best = best === null ? z : Math.max(best, z);
      }
    }
  }
  return best;
}

/** Measures every place: the middle of its organ, on the skin right in front of it. */
export default function bodyPlaces(all: readonly Part[], skin: Mesh): BodyPlace[] {
  const top = skin.points.reduce((most, value, at) => (
    at % 3 === 1 ? Math.max(most, value) : most), -Infinity);
  return rules.map(({ part, ...rule }) => {
    const parts = all.filter(({ name }) => part.test(name));
    if (!parts.length) throw new Error(`The atlas has no part for ${rule.slug}.`);
    const [low, high] = [[Infinity, Infinity], [-Infinity, -Infinity]];
    parts.forEach(({ mesh: { points } }) => {
      for (let at = 0; at < points.length; at += 1) {
        if (at % 3 < 2) {
          low[at % 3] = Math.min(low[at % 3]!, points[at]!);
          high[at % 3] = Math.max(high[at % 3]!, points[at]!);
        }
      }
    });
    const x = (low[0]! + high[0]!) / 2;
    // The crown is the highest point of the bones, and the skin is above it.
    const y = rule.slug === 'topo-da-cabeca' ? top - 0.03 : (low[1]! + high[1]!) / 2;
    const z = front(skin, x, y);
    if (z === null) throw new Error(`The skin is not in front of ${rule.slug}.`);
    const round = (value: number) => Math.round(value * 1000) / 1000;
    return {
      ...rule,
      x: round(x),
      y: round(y),
      z: round(z),
      concepts: [...new Set(parts.map(({ concept }) => concept))],
    };
  });
}

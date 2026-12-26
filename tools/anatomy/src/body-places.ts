import type { Sex } from './bodies.ts';
import type { AtlasPart, Mesh } from './mesh.ts';

export type Part = AtlasPart & { concept: string };
type Rule = {
  slug: string; name: string;
  /** The parts of the atlas whose middle is the place; a woman may have her own ones. */
  part?: RegExp;
  women?: RegExp;
  /** The system that shows the organ; null for a place of the skin itself. */
  system: string | null;
  /** The place is on the back of the body. */
  back?: boolean;
};
type Point = { x: number; y: number; z: number; concepts: string[] };
export type BodyPlace = Omit<Rule, 'part' | 'women' | 'back'> & Record<Sex, Point | null>;
export type Measured = { parts: readonly Part[]; skin: Mesh };

/** The part of the atlas that each place of the body is measured on (023/FR-019). */
const rules: Rule[] = [
  {
    slug: 'couro-cabeludo-frontal', name: 'Couro cabeludo frontal', part: /^(frontal bone)$/iu, system: null,
  },
  {
    slug: 'topo-da-cabeca', name: 'Topo da cabeça', part: /^(left parietal bone|right parietal bone)$/iu, system: null,
  },
  {
    slug: 'hipofise', name: 'Hipófise', part: /^(pituitary gland)$/iu, system: 'endocrine',
  },
  {
    slug: 'lobo-frontal', name: 'Lobo frontal', part: /^(left middle frontal gyrus)$/iu, system: 'nervous',
  },
  {
    slug: 'amigdala', name: 'Amígdala cerebral', part: /^(right amygdala)$/iu, system: 'nervous',
  },
  {
    slug: 'rosto', name: 'Rosto', part: /^(mandible)$/iu, system: null,
  },
  {
    slug: 'laringe', name: 'Laringe', part: /^(thyroid cartilage)$/iu, system: 'respiratory',
  },
  {
    slug: 'carotida', name: 'Artéria carótida', part: /^(left common carotid artery)$/iu, system: 'cardiovascular',
  },
  {
    slug: 'mama', name: 'Mama', part: /^(sternocostal part of right pectoralis major)$/iu, women: /^right breast$/iu, system: null,
  },
  {
    slug: 'peito', name: 'Peito', part: /^(body of sternum)$/iu, system: null,
  },
  {
    slug: 'coracao', name: 'Coração', part: /^wall of ventricle$/iu, system: 'cardiovascular',
  },
  {
    slug: 'figado', name: 'Fígado', part: /lobe of liver$|hepatovenous segment/iu, system: 'digestive',
  },
  {
    slug: 'pancreas', name: 'Pâncreas', part: /^(pancreas)$/iu, system: 'digestive',
  },
  {
    slug: 'rim', name: 'Rim', part: /^(left kidney)$/iu, system: 'urinary',
  },
  {
    slug: 'abdome', name: 'Abdome', part: /^(third lumbar vertebra)$/iu, system: null,
  },
  {
    slug: 'costas', name: 'Costas', part: /^(left longissimus thoracis|right longissimus thoracis)$/iu, system: null, back: true,
  },
  {
    slug: 'lombar', name: 'Lombar', part: /^(left iliocostalis lumborum|right iliocostalis lumborum)$/iu, system: 'muscular', back: true,
  },
  {
    slug: 'biceps', name: 'Bíceps', part: /^(long head of left biceps brachii)$/iu, system: 'muscular',
  },
  {
    slug: 'braco', name: 'Artéria braquial', part: /^(left brachial artery)$/iu, system: 'cardiovascular',
  },
  {
    slug: 'antebraco', name: 'Veia do antebraço', part: /^(right median antebrachial vein)$/iu, system: 'cardiovascular',
  },
  {
    slug: 'flanco', name: 'Flanco', part: /^(right external oblique)$/iu, system: null,
  },
  {
    slug: 'ovario', name: 'Ovário', women: /^left ovary$/iu, system: 'reproductive',
  },
  {
    slug: 'utero', name: 'Útero', women: /^uterus$/iu, system: 'reproductive',
  },
  {
    slug: 'vasos-pudendos', name: 'Vasos pudendos internos', part: /^(left internal pudendal vein)$/iu, system: 'cardiovascular',
  },
  {
    slug: 'prostata', name: 'Próstata', part: /^(prostate)$/iu, system: 'reproductive',
  },
  {
    slug: 'regiao-genital', name: 'Região genital', part: /^(corpus cavernosum of penis)$/iu, women: /^pubis$/iu, system: null,
  },
  {
    slug: 'testiculo', name: 'Testículo', part: /^(left testis)$/iu, system: 'reproductive',
  },
  {
    slug: 'epididimo', name: 'Epidídimo', part: /^(right epididymis)$/iu, system: 'reproductive',
  },
  {
    slug: 'coxa', name: 'Coxa', part: /^(right vastus lateralis)$/iu, system: 'muscular',
  },
  {
    slug: 'joelho', name: 'Tendão patelar', part: /^(left patella)$/iu, system: 'muscular',
  },
  {
    slug: 'perna', name: 'Veia da perna', part: /^(left popliteal vein)$/iu, system: 'cardiovascular',
  },
];

/** The skin in front of one place, or behind it; null when the place is outside its outline. */
function skinAt({ points, faces }: Mesh, x: number, y: number, back: boolean): number | null {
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
        best = best === null ? z : Math[back ? 'min' : 'max'](best, z);
      }
    }
  }
  return best;
}

/** Measures one place on one body: the middle of its organ, on the skin before or behind it. */
function pointOf(
  {
    slug, part, women, back = false,
  }: Rule,
  sex: Sex,
  { parts: all, skin }: Measured,
): Point | null {
  const shape = sex === 'women' ? women ?? part : part;
  const parts = shape ? all.filter(({ name }) => shape.test(name)) : [];
  if (!parts.length) return null;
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
  const top = skin.points.reduce((most, value, at) => (
    at % 3 === 1 ? Math.max(most, value) : most), -Infinity);
  // The crown is the highest point of the bones, and the skin is above it.
  const y = slug === 'topo-da-cabeca' ? top - 0.03 : (low[1]! + high[1]!) / 2;
  const z = skinAt(skin, x, y, back);
  if (z === null) throw new Error(`The skin does not cover ${slug}.`);
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    x: round(x),
    y: round(y),
    z: round(z),
    concepts: [...new Set(parts.map(({ concept }) => concept))],
  };
}

/** Measures every place on the body of a man and on the one of a woman (023/FR-019). */
export default function bodyPlaces(bodies: Record<Sex, Measured>): BodyPlace[] {
  return rules.map((rule) => {
    const place = {
      slug: rule.slug,
      name: rule.name,
      system: rule.system,
      men: pointOf(rule, 'men', bodies.men),
      women: pointOf(rule, 'women', bodies.women),
    };
    if (!place.men && !place.women) throw new Error(`The atlas has no part for ${rule.slug}.`);
    return place;
  });
}

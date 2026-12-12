export type MoleculeTab = {
  slug: string;
  name: string;
  structure: string;
  sequence: string;
  origin: string;
  calculated: boolean;
};

type Scalars = Record<string, string | number | null | undefined>;

export type MoleculeSource = {
  slug: string;
  name: string;
  scalars?: Scalars;
};

const read = (scalars: Scalars | undefined, key: string): string => {
  const value = scalars?.[key];
  return value === null || value === undefined ? '' : String(value).trim();
};

/** One tab per blend component. A missing sheet stays a tab, with no invented model. */
export function moleculeTabs(
  components: { slug: string; name: string }[],
  products: (MoleculeSource | null)[],
): MoleculeTab[] {
  if (components.length < 2) return [];
  return components.map((component) => {
    const product = products.find((item) => item?.slug === component.slug) ?? null;
    const origin = read(product?.scalars, 'moleculeSource');
    return {
      slug: component.slug,
      name: product?.name || component.name,
      structure: read(product?.scalars, 'moleculeStructure'),
      sequence: read(product?.scalars, 'aminoAcidSequence'),
      origin,
      calculated: /generated|calculated|comput/iu.test(origin),
    };
  });
}

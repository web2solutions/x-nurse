import { z } from 'zod';

export const bodyFeatures = [
  'adiposity', 'lean', 'visceral', 'hair', 'skin', 'expression', 'scar', 'inflammation',
  'pigment', 'appetite', 'metabolic', 'endocrine', 'repair', 'neural', 'sleep', 'immune',
  'bone', 'vascular', 'respiratory', 'cellular', 'reproductive', 'pain',
] as const;
export const bodyRegions = [
  'body', 'face', 'scalp', 'abdomen', 'arm', 'leg', 'chest', 'head', 'joint', 'skin', 'pelvis',
] as const;
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u).max(120);
const words = z.object({
  pt: z.string().trim().min(1).max(1000),
  en: z.string().trim().min(1).max(1000),
});
const span = z.object({
  from: z.number().finite().min(0).max(100_000),
  to: z.number().finite().min(0).max(100_000),
  unit: z.enum(['minuto', 'hora', 'dia', 'semana', 'mes']),
}).refine((value) => value.to >= value.from, 'The published span must be ordered.');
const source = z.object({
  id,
  title: z.string().trim().min(1).max(300),
  url: z.url().max(1000).refine((value) => value.startsWith('https://'), 'HTTPS source required.'),
  route: z.string().trim().min(1).max(300),
  population: z.string().trim().min(1).max(500),
  context: words,
});
const reviewedSource = source.extend({ basis: z.enum(['clinical', 'experimental', 'reference']) });
const frame = z.object({
  label: words,
  text: words,
  span: span.nullable(),
  value: z.number().finite().min(0).max(1),
});
const channel = z.object({
  id,
  feature: z.enum(bodyFeatures),
  region: z.enum(bodyRegions),
  mode: z.enum(['appearance', 'mechanism']),
  label: words,
  context: words,
  sourceIds: z.array(id).min(1).max(12),
  frames: z.array(frame).min(2).max(24),
});
const fields = {
  version: z.literal(1),
  compoundSlug: id,
  channels: z.array(channel).max(16),
};

type TimelineReferences = {
  sources: readonly { id: string }[];
  channels: readonly { id: string; sourceIds: readonly string[] }[];
};

class BodyTimelineIntegrity {
  static validate(value: TimelineReferences, context: z.RefinementCtx): void {
    const sourceIds = new Set(value.sources.map((item) => item.id));
    const channelIds = new Set(value.channels.map((item) => item.id));
    if (sourceIds.size !== value.sources.length || channelIds.size !== value.channels.length) {
      context.addIssue({ code: 'custom', message: 'Source and channel identities must be unique.' });
    }
    value.channels.forEach((item, index) => {
      if (item.sourceIds.some((one) => !sourceIds.has(one))) {
        context.addIssue({
          code: 'custom',
          path: ['channels', index, 'sourceIds'],
          message: 'Every channel requires its retained source.',
        });
      }
    });
  }
}

/** Public, sourced illustration data; publication administration is deliberately absent. */
export const publicBodyTimelineSchema = z.object({
  ...fields,
  published: z.literal(true),
  sources: z.array(source).max(40),
}).strict().superRefine(BodyTimelineIntegrity.validate);
export type PublicBodyTimeline = z.infer<typeof publicBodyTimelineSchema>;
export type BodyFeature = typeof bodyFeatures[number];
export type BodyRegion = typeof bodyRegions[number];
export type BodyTimelineChannel = PublicBodyTimeline['channels'][number];

/** The catalog stores review disposition alongside each exact compound's authored sequence. */
export const bodyTimelineDocumentSchema = z.object({
  ...fields,
  review: z.object({
    status: z.enum(['published', 'withheld']),
    checkedAt: z.iso.date(),
    note: z.string().max(4000),
  }),
  sources: z.array(reviewedSource).max(40),
}).superRefine(BodyTimelineIntegrity.validate).superRefine((value, context) => {
  value.channels.forEach((item, index) => {
    const sources = value.sources.filter((one) => item.sourceIds.includes(one.id));
    if (item.mode === 'appearance' && !sources.some((one) => one.basis === 'clinical')) {
      const untimedHair = item.feature === 'hair' && item.frames.every((one) => one.span === null);
      if (!untimedHair) {
        context.addIssue({
          code: 'custom',
          path: ['channels', index],
          message: 'Experimental findings do not establish a clinical appearance timeline.',
        });
      }
    }
  });
});
export type BodyTimelineDocument = z.infer<typeof bodyTimelineDocumentSchema>;

class BodyTimelineProjection {
  static public(document: BodyTimelineDocument): PublicBodyTimeline | null {
    if (document.review.status !== 'published') return null;
    const { review, sources, ...content } = document;
    return publicBodyTimelineSchema.parse({
      ...content,
      published: true,
      sources: sources.map(({ basis, ...item }) => item),
    });
  }
}

export const bodyTimelineSchema = z.union([
  bodyTimelineDocumentSchema.transform(BodyTimelineProjection.public), publicBodyTimelineSchema,
]);

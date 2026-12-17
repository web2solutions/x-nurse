import { z } from 'zod';

/** Customer inventory contracts (XNU-81, 001/FR-007 to FR-009, FR-020, FR-046). */

const amount = z.number().positive().max(1_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const note = z.string().trim().max(80).nullable()
  .optional();

export const itemStates = ['arriving', 'sealed', 'in_use', 'empty', 'discarded'] as const;

export const newItemSchema = z.object({
  productSlug: z.string().min(1).max(120),
  quantityMode: z.enum(['mass', 'liquid']),
  totalMg: amount.nullable().optional(),
  concentrationMgPerMl: amount.nullable().optional(),
  volumeMl: amount.nullable().optional(),
  needsReconstitution: z.boolean(),
  nickname: note,
  batch: note,
  protocolId: z.string().min(1).max(64).nullable()
    .optional(),
});

export const reconstituteSchema = z.object({ volumeMl: amount, day: day.nullable().optional() });

export const useSchema = z.object({ amountMg: amount });

/** The label photo the item proposal reads (001/FR-027); the same base64 shape the lab
 * proposal uses, image content types only — a label is never a PDF. */
export const labelPhotoContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const labelPhotoFileSchema = z.object({
  contentType: z.enum(labelPhotoContentTypes),
  dataBase64: z.string().min(1).max(7_200_000),
});

export const newItemProposalSchema = z.object({ file: labelPhotoFileSchema });

/** The proposal contract (001/FR-027, plan 001 §11): the item fields the reading proposes,
 * the adapter's low-confidence indication, the in-process poor-image warning, and the
 * literal `saved: false` of NFR-004 — a proposal never saves on its own. */
export const itemProposalSchema = z.object({
  productName: z.string().trim().min(1).max(160),
  quantityMode: z.enum(['mass', 'liquid']),
  totalMg: amount.nullable(),
  concentrationMgPerMl: amount.nullable(),
  volumeMl: amount.nullable(),
  needsReconstitution: z.boolean(),
  confidence: z.boolean(),
  qualityWarning: z.string().nullable(),
  saved: z.literal(false),
});

export const editItemSchema = z.object({ nickname: note, batch: note });

export type ItemEdit = z.input<typeof editItemSchema>;

export const inventoryItemSchema = z.object({
  id: z.string(),
  productId: z.string().nullable(),
  productName: z.string(),
  quantityMode: z.enum(['mass', 'liquid']),
  state: z.enum(itemStates),
  totalMg: z.number(),
  remainingMg: z.number(),
  concentrationMgPerMl: z.number().nullable(),
  volumeMl: z.number().nullable(),
  needsReconstitution: z.boolean(),
  reconstitutedOn: day.nullable(),
  reconstitutedShelfDays: z.number().nullable(),
  expiresOn: day.nullable(),
  nickname: z.string().nullable(),
  batch: z.string().nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
});

export const inventoryListSchema = z.object({ items: z.array(inventoryItemSchema) });

export type NewItem = z.input<typeof newItemSchema>;
export type NewItemProposal = z.input<typeof newItemProposalSchema>;
export type ItemProposal = z.infer<typeof itemProposalSchema>;
export type InventoryItem = z.infer<typeof inventoryItemSchema>;
export type ItemState = (typeof itemStates)[number];

export const inventoryPaths = {
  items: '/v1/app/inventory',
  proposals: '/v1/app/inventory/proposals',
  archive: '/v1/app/inventory/archive',
  reconstitute: '/v1/app/inventory/:id/reconstitute',
  open: '/v1/app/inventory/:id/open',
  use: '/v1/app/inventory/:id/use',
  finish: '/v1/app/inventory/:id/finish',
  item: '/v1/app/inventory/:id',
  discard: '/v1/app/inventory/:id/discard',
} as const;

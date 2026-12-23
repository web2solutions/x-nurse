import { z } from 'zod';

/** The group's settings (XNU-81, 001/FR-003, NFR-003, decision 0010). */

export const groupSettingsSchema = z.object({
  name: z.string().max(80),
  timeZone: z.string().min(1).max(64),
  confirmationMode: z.enum(['manual', 'assume']),
});

export type GroupSettings = z.infer<typeof groupSettingsSchema>;

export const groupExportRequestSchema = z.object({
  password: z.string().min(1).max(1024).optional(),
  idToken: z.string().min(1).max(4096).optional(),
}).refine((value) => Boolean(value.password || value.idToken), {
  message: 'password or idToken',
});

export const groupExportLinkSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

const exportRows = z.array(z.record(z.string(), z.unknown()));

export const groupExportPayloadSchema = z.object({
  groupId: z.string(),
  exportedAt: z.string(),
  members: z.array(z.object({
    id: z.string(),
    name: z.string(),
    role: z.string(),
  })),
  files: z.array(z.object({
    id: z.string(),
    kind: z.string(),
    contentType: z.string(),
    bytesBase64: z.string(),
  })),
  records: z.object({
    group: exportRows,
    inventoryItems: exportRows,
    usageLogs: exportRows,
    protocols: exportRows,
    scheduledDoses: exportRows,
    doseAdjustments: exportRows,
    purchaseOrders: exportRows,
    purchaseOrderItems: exportRows,
    labResults: exportRows,
    labResultValues: exportRows,
    memberWeights: exportRows,
    progressPhotos: exportRows,
    profiles: exportRows,
    routines: exportRows,
    trainingSessions: exportRows,
    trainingSets: exportRows,
    diaryEntries: exportRows,
    nutritionSettings: exportRows,
    measurements: exportRows,
    cycleEstimates: exportRows,
  }),
});

export const groupPaths = {
  settings: '/v1/app/group',
  export: '/v1/app/group/export',
  exportDownload: '/v1/app/group/export/:token',
} as const;

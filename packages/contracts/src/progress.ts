import { z } from 'zod';

/** Progress contracts (012/FR-010..FR-013, 001/FR-023): weight records and progress photos. */

export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const photoAngles = ['front', 'side', 'back'] as const;

export const photoContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const photoFileSchema = z.object({
  contentType: z.enum(photoContentTypes),
  /** Base64 of at most 5 MB of bytes (012/NFR-005). */
  dataBase64: z.string().min(1).max(7_200_000),
});

export const progressPhotoSchema = z.object({
  id: z.string(),
  angle: z.enum(photoAngles),
  note: z.string().nullable(),
  url: z.string(),
  createdAt: z.string(),
});

export const weightRecordSchema = z.object({
  day: daySchema,
  weightKg: z.number().positive().max(700),
  note: z.string().nullable(),
  photos: z.array(progressPhotoSchema),
});

export const progressListSchema = z.object({
  memberId: z.string(),
  records: z.array(weightRecordSchema),
});

export const putWeightSchema = z.object({
  memberId: z.string().min(1).max(64),
  weightKg: z.number().positive().max(700),
  note: z.string().trim().max(280).nullable()
    .optional(),
});

export const addPhotoSchema = z.object({
  memberId: z.string().min(1).max(64),
  angle: z.enum(photoAngles),
  note: z.string().trim().max(280).nullable()
    .optional(),
  file: photoFileSchema,
});

export type PhotoAngle = (typeof photoAngles)[number];
export type ProgressPhoto = z.infer<typeof progressPhotoSchema>;
export type WeightRecord = z.infer<typeof weightRecordSchema>;
export type ProgressList = z.infer<typeof progressListSchema>;
export type PutWeight = z.input<typeof putWeightSchema>;
export type AddPhoto = z.input<typeof addPhotoSchema>;

export const progressPaths = {
  records: '/v1/app/progress',
  day: '/v1/app/progress/:day',
  photos: '/v1/app/progress/:day/photos',
  photo: '/v1/app/progress/photos/:id',
  /** The grant-signed download of decision 0025; the query carries the grant, not a session. */
  file: '/v1/app/files/:id',
} as const;

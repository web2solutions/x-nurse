import { z } from 'zod';
import { daySchema } from './progress';

/** Lab result contracts (012/FR-020, FR-021; 001/FR-040). No course-of-action text anywhere. */

export const labSources = ['photo', 'pdf', 'typed'] as const;

export const labFileContentTypes = [
  'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
] as const;

export const analyteInputSchema = z.object({
  analyte: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(40),
  unit: z.string().trim().min(1).max(20),
});

export const analyteSchema = z.object({
  analyte: z.string(),
  value: z.string(),
  unit: z.string(),
});

export const labFileSchema = z.object({
  contentType: z.enum(labFileContentTypes),
  dataBase64: z.string().min(1).max(7_200_000),
});

export const newLabResultSchema = z.object({
  memberId: z.string().min(1).max(64),
  collectedOn: daySchema,
  source: z.enum(labSources),
  values: z.array(analyteInputSchema).min(1).max(100),
  file: labFileSchema.nullable()
    .optional(),
}).superRefine((input, context) => {
  if (input.source !== 'typed' && !input.file) {
    context.addIssue({ code: 'custom', path: ['file'], message: 'file_required' });
  }
  if (input.source === 'pdf' && input.file?.contentType !== 'application/pdf') {
    context.addIssue({ code: 'custom', path: ['file'], message: 'file_type' });
  }
});

export const editLabResultSchema = z.object({
  values: z.array(analyteInputSchema).min(1).max(100),
});

export const labResultSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  memberName: z.string(),
  collectedOn: daySchema,
  source: z.enum(labSources),
  file: z.object({ id: z.string(), contentType: z.string(), url: z.string() }).nullable(),
  values: z.array(analyteSchema),
  createdAt: z.string(),
});

export const labListSchema = z.object({
  memberId: z.string(),
  results: z.array(labResultSchema),
});

export type AnalyteInput = z.input<typeof analyteInputSchema>;
export type LabResult = z.infer<typeof labResultSchema>;
export type NewLabResult = z.input<typeof newLabResultSchema>;

export const labPaths = {
  exams: '/v1/app/exams',
  exam: '/v1/app/exams/:id',
} as const;

import { z } from 'zod';

export const attendancePaths = {
  create: '/v1/app/attendances',
  one: '/v1/app/attendances/:id',
  consent: '/v1/app/attendances/:id/consent',
  signals: '/v1/app/attendances/:id/signals',
  recording: '/v1/app/attendances/:id/recording',
  grantProfessional: '/v1/admin/accounts/:id/professional',
};

export const attendanceCreateSchema = z.object({
  patientAccountId: z.string().uuid(),
});

export const attendanceSignalSchema = z.object({
  kind: z.enum(['offer', 'answer', 'ice']),
  payload: z.string().min(1).max(20_000),
});

export const attendanceRecordingSchema = z.object({
  recording: z.string().min(1).max(2_000_000),
});

export const attendanceViewSchema = z.object({
  id: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  patientAccountId: z.string().uuid(),
  professionalConsent: z.boolean(),
  patientConsent: z.boolean(),
  recordingStored: z.boolean(),
  viewerRole: z.enum(['professional', 'patient']),
});

export type AttendanceView = z.infer<typeof attendanceViewSchema>;

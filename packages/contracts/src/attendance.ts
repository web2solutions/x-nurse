import { z } from 'zod';

export const attendancePaths = {
  create: '/v1/app/attendances',
  list: '/v1/app/attendances',
  one: '/v1/app/attendances/:id',
  consent: '/v1/app/attendances/:id/consent',
  signals: '/v1/app/attendances/:id/signals',
  recording: '/v1/app/attendances/:id/recording',
  release: '/v1/app/attendances/:id/release',
  grantProfessional: '/v1/admin/accounts/:id/professional',
  professionalCreate: '/v1/professional/attendances',
  professionalOne: '/v1/professional/attendances/:id',
  professionalConsent: '/v1/professional/attendances/:id/consent',
  professionalSignals: '/v1/professional/attendances/:id/signals',
  professionalRecording: '/v1/professional/attendances/:id/recording',
  professionalRecord: '/v1/professional/attendances/:id/record',
  operatorCreate: '/v1/admin/attendances',
  operatorOne: '/v1/admin/attendances/:id',
  operatorConsent: '/v1/admin/attendances/:id/consent',
  operatorSignals: '/v1/admin/attendances/:id/signals',
  operatorRecording: '/v1/admin/attendances/:id/recording',
};

export const attendanceCreateSchema = z.object({
  patientAccountId: z.string().uuid(),
});

export const attendanceOperatorCreateSchema = z.object({
  patientAccountId: z.string().uuid(),
  purpose: z.enum(['kyc', 'test']),
});

export const attendanceGrantSchema = z.object({
  grantId: z.string().uuid(),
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
  patientAccountId: z.string().uuid().optional(),
  grantId: z.string().uuid().optional(),
  purpose: z.enum(['kyc', 'test']).optional(),
  professionalConsent: z.boolean(),
  patientConsent: z.boolean(),
  recordingStored: z.boolean(),
  recordReleased: z.boolean(),
  viewerRole: z.enum(['professional', 'patient']),
});

export const attendanceListSchema = z.object({
  attendances: z.array(attendanceViewSchema),
});

export type AttendanceView = z.infer<typeof attendanceViewSchema>;

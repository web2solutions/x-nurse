import { z } from 'zod';

/** Customer auth routes of S1 (002/FR-026, FR-027, FR-030). */

/**
 * CSRF double-submit pair (XNU-42, 002/plan §4): the API sets the renewal credential in the
 * HttpOnly `__Host-xn_renew` cookie and a random marker in the readable `__Host-xn_csrf`
 * cookie; the client echoes that marker in this header on the cookie routes. A cross-site
 * form cannot read the marker, so it cannot produce the header.
 */
export const csrfCookieName = '__Host-xn_csrf';

/** Readable marker for the backoffice renewal cookie (003/FR-033, 002/FR-026). */
export const operatorCsrfCookieName = '__Host-xn_op_csrf';

export const csrfHeaderName = 'x-csrf-token';

export const signUpRequestSchema = z.object({
  email: z.string().max(254),
  password: z.string().max(1024),
  timeZone: z.string().max(64),
  /** The affiliate code of the link the person came through (002/FR-020). */
  ref: z.string().max(64).optional(),
});

export const confirmRequestSchema = z.object({ token: z.string().min(1).max(256) });

export const signInRequestSchema = z.object({
  email: z.string().max(254),
  password: z.string().max(1024),
});

/** Google ID token from the sign-in screen (001/FR-001, decision 0038). */
export const googleSignInRequestSchema = z.object({
  idToken: z.string().min(1).max(4096),
  timeZone: z.string().max(64),
  /** The affiliate code of the link; it counts only when the sign-in creates the account. */
  ref: z.string().max(64).optional(),
});

/** Password recovery (002/FR-004, FR-028): request a link, then set a new password with it. */
export const forgotPasswordRequestSchema = z.object({ email: z.string().max(254) });

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(1).max(256),
  password: z.string().max(1024),
});

/**
 * Signed-in password change (002/FR-029, FR-030): the current password is the
 * re-authentication, so a stolen access credential alone cannot rotate the password.
 */
export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  password: z.string().max(1024),
});

/** Re-authentication that ends one session or every session (018/FR-003, 002/FR-029). */
export const endSessionRequestSchema = z.object({
  password: z.string().min(1).max(1024).optional(),
  idToken: z.string().min(1).max(4096).optional(),
}).refine((value) => Boolean(value.password || value.idToken), {
  message: 'password or idToken',
});

/** Re-authentication that deletes the account (002/FR-029). */
export const closeAccountRequestSchema = z.object({
  password: z.string().min(1).max(1024).optional(),
  idToken: z.string().min(1).max(4096).optional(),
}).refine((value) => Boolean(value.password || value.idToken), {
  message: 'password or idToken',
});

export const accountSessionSchema = z.object({
  id: z.string().uuid(),
  device: z.string(),
  signedInAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  current: z.boolean(),
});

export const accountSessionListSchema = z.object({
  sessions: z.array(accountSessionSchema),
});

export const signUpResponseSchema = z.object({ status: z.literal('confirmation_required') });

export const confirmResponseSchema = z.object({ status: z.literal('confirmed') });

/** Same answer whether or not the address has an account, so recovery reveals no customer. */
export const forgotPasswordResponseSchema = z.object({ status: z.literal('recovery_sent') });

export const resetPasswordResponseSchema = z.object({ status: z.literal('reset') });

export const changePasswordResponseSchema = z.object({ status: z.literal('changed') });

/** The access credential stays in memory; the renewal credential travels only in a cookie. */
export const sessionResponseSchema = z.object({
  accessToken: z.string().min(1),
  accessExpiresAt: z.iso.datetime(),
  email: z.string(),
  /** CSRF marker for cookie routes; a page on another origin cannot read the API cookie. */
  csrfToken: z.string().min(1),
});

export const meResponseSchema = z.object({
  email: z.string(),
  hasPassword: z.boolean(),
  googleLinked: z.boolean(),
});

/** Signed-in account language (032/FR-002). */
export const accountLanguageSchema = z.enum(['en', 'pt']);

export const languageResponseSchema = z.object({
  language: accountLanguageSchema,
});

export const languageRequestSchema = z.object({
  language: accountLanguageSchema,
});

export const changeEmailRequestSchema = z.object({
  email: z.string().max(254),
  password: z.string().min(1).max(1024).optional(),
  idToken: z.string().min(1).max(4096).optional(),
}).refine((value) => Boolean(value.password || value.idToken), {
  message: 'password or idToken',
});

export const changeEmailResponseSchema = z.object({ status: z.literal('confirmation_sent') });

export const confirmEmailChangeResponseSchema = z.object({ status: z.literal('changed') });

const liveProbeSchema = z.object({
  email: z.string(),
  csrfToken: z.string().min(1),
});

/**
 * Read-only session probe: does not rotate the renewal credential (005/FR-033). Nobody signed in is
 * an answer, not a refusal, so a visitor makes no error in the browser (decision 0030).
 */
export const sessionProbeSchema = z.union([liveProbeSchema, z.object({ email: z.null() })]);

export type SignUpRequest = z.infer<typeof signUpRequestSchema>;
export type SignInRequest = z.infer<typeof signInRequestSchema>;
export type GoogleSignInRequest = z.infer<typeof googleSignInRequestSchema>;
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;
export type EndSessionRequest = z.infer<typeof endSessionRequestSchema>;
export type AccountSession = z.infer<typeof accountSessionSchema>;
export type AccountSessionList = z.infer<typeof accountSessionListSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type SessionProbe = z.infer<typeof liveProbeSchema>;
export type SessionProbeAnswer = z.infer<typeof sessionProbeSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
export type AccountLanguage = z.infer<typeof accountLanguageSchema>;
export type LanguageResponse = z.infer<typeof languageResponseSchema>;
export type LanguageRequest = z.infer<typeof languageRequestSchema>;

export const authErrorCodes = [
  'validation_failed',
  'invalid_credentials',
  'confirmation_required',
  'invalid_token',
  'session_ended',
  'unauthorized',
  'reauth_failed',
  'not_found',
] as const;

export type AuthErrorCode = (typeof authErrorCodes)[number];

export const appAuthPaths = {
  signUp: '/v1/app/auth/sign-up',
  confirm: '/v1/app/auth/confirm',
  signIn: '/v1/app/auth/sign-in',
  google: '/v1/app/auth/google',
  renew: '/v1/app/auth/renew',
  session: '/v1/app/auth/session',
  signOut: '/v1/app/auth/sign-out',
  forgotPassword: '/v1/app/auth/forgot-password',
  resetPassword: '/v1/app/auth/reset-password',
  /** Cookie route (CSRF-guarded) so the server knows the session that survives (002/FR-030). */
  changePassword: '/v1/app/auth/change-password',
  changeEmail: '/v1/app/auth/change-email',
  confirmEmailChange: '/v1/app/auth/confirm-email-change',
  sessions: '/v1/app/auth/sessions',
  endSession: '/v1/app/auth/sessions/:id/end',
  endAllSessions: '/v1/app/auth/sessions/end-all',
  me: '/v1/app/me',
  language: '/v1/app/language',
} as const;

import { validationErrorMessage, type Locale } from '@x-nurse/i18n';
import { z } from 'zod';

export const validationFailedCode = 'validation_failed';

export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  fields: z.array(z.string()),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

function fieldNames(error: z.ZodError): string[] {
  return error.issues.reduce<string[]>((names, issue) => {
    const name = issue.path.map((part) => String(part)).join('.');
    if (name === '' || names.includes(name)) {
      return names;
    }
    return [...names, name];
  }, []);
}

export function parseBody<T extends z.ZodType>(
  schema: T,
  body: unknown,
  locale: Locale,
): ParseResult<z.output<T>> {
  const parsed = schema.safeParse(body);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  return {
    ok: false,
    error: {
      code: validationFailedCode,
      message: validationErrorMessage(locale),
      fields: fieldNames(parsed.error),
    },
  };
}

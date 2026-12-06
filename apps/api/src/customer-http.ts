import {
  AttemptLimit,
  type AccountResult,
  type RegisterCommand,
  type SignInCommand,
} from '@x-nurse/application';
import {
  parseBody,
  publicAccountSchema,
  registerInputSchema,
  signInInputSchema,
} from '@x-nurse/contracts';
import {
  ruleErrorMessage,
  validationErrorMessage,
  type Locale,
} from '@x-nurse/i18n';
import type { ApiResponse } from './handle';

export interface Registration {
  execute(command: RegisterCommand): Promise<AccountResult>;
}

export interface SigningIn {
  execute(command: SignInCommand): Promise<AccountResult>;
}

const rejectedCopy: Record<Locale, string> = {
  en: 'Those details were not accepted.',
  pt: 'Esses dados não foram aceitos.',
};

function limited(locale: Locale): ApiResponse {
  return {
    status: 429,
    body: {
      code: 'rate_limited',
      message: ruleErrorMessage(locale, 'rate_limited'),
      fields: [],
    },
  };
}

function failure(error: unknown): ApiResponse {
  const name = error instanceof Error ? error.name : 'Error';
  process.stderr.write(`customer request failed: ${name}\n`);
  return {
    status: 500,
    body: { code: 'unavailable', message: 'unavailable', fields: [] },
  };
}

function ready(result: AccountResult, locale: Locale, status: number): ApiResponse {
  if (result.status === 'rejected') {
    if (result.code === 'rate_limited') {
      return limited(locale);
    }
    if (result.code === 'validation_failed') {
      return {
        status: 400,
        body: {
          code: 'validation_failed',
          message: validationErrorMessage(locale),
          fields: result.fields,
        },
      };
    }
    return {
      status: 400,
      body: {
        code: 'rejected',
        message: rejectedCopy[locale],
        fields: [],
      },
    };
  }
  const parsed = publicAccountSchema.safeParse(result.account);
  if (!parsed.success) {
    return {
      status: 500,
      body: { code: 'invalid_response', message: 'invalid response', fields: [] },
    };
  }
  return { status, body: parsed.data };
}

export class CustomerHttp {
  private readonly registration: Registration;

  private readonly signingIn: SigningIn;

  private readonly attempts: AttemptLimit;

  constructor(
    registration: Registration,
    signingIn: SigningIn,
    attempts: AttemptLimit,
  ) {
    this.registration = registration;
    this.signingIn = signingIn;
    this.attempts = attempts;
  }

  async register(
    body: unknown,
    locale: Locale,
    rateKey: string,
    now: Date,
  ): Promise<ApiResponse> {
    if (!this.attempts.allow(rateKey, now)) {
      return limited(locale);
    }
    const parsed = parseBody(registerInputSchema, body, locale);
    if (!parsed.ok) {
      return { status: 400, body: parsed.error };
    }
    try {
      const result = await this.registration.execute(parsed.data);
      return ready(result, locale, 201);
    } catch (error) {
      return failure(error);
    }
  }

  async signIn(
    body: unknown,
    locale: Locale,
    rateKey: string,
    now: Date,
  ): Promise<ApiResponse> {
    if (!this.attempts.allow(rateKey, now)) {
      return limited(locale);
    }
    const parsed = parseBody(signInInputSchema, body, locale);
    if (!parsed.ok) {
      return { status: 400, body: parsed.error };
    }
    try {
      const result = await this.signingIn.execute(parsed.data);
      return ready(result, locale, 200);
    } catch (error) {
      return failure(error);
    }
  }
}

export type RevealResult = {
  shown: boolean;
  code: string | null;
  until: number | null;
  value?: string;
};

export const revealNeedsJustification = true;

export function readReveal(input: {
  value: string;
  until: Date;
  now: Date;
  audit: string;
}): { shown: boolean; value: string | null; audit: string } {
  if (input.now.getTime() >= input.until.getTime()) {
    return { shown: false, value: null, audit: input.audit };
  }
  return { shown: true, value: input.value, audit: input.audit };
}

export async function revealHealth(input: {
  justification: string;
  minutes: number;
  value: string;
  writeAudit: () => Promise<void>;
}): Promise<RevealResult> {
  if (input.justification.trim().length === 0 || input.minutes <= 0) {
    return {
      shown: false, code: 'validation_failed', until: null,
    };
  }
  try {
    await input.writeAudit();
  } catch (error) {
    const failed = error instanceof Error;
    return {
      shown: false,
      code: failed ? 'audit_failed' : 'audit_failed',
      until: null,
    };
  }
  return {
    shown: true,
    code: null,
    until: input.minutes,
    value: input.value,
  };
}

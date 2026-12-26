import { Disclaimer } from '@x-nurse/ui';
import { notices } from './copy';

/** The one notice of a screen, with only what is true of that screen (029/FR-006). */
export function Notice({ of }: { of: keyof typeof notices }) {
  return <Disclaimer>{notices[of]}</Disclaimer>;
}

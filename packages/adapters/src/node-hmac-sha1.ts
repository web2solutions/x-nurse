import { createHmac } from 'node:crypto';
import type { HmacSha1 } from '@x-nurse/application';

/** HMAC-SHA-1 from node:crypto: the vetted code behind second-factor codes (ASVS 6.2.2). */
const nodeHmacSha1: HmacSha1 = async (key, message) => (
  new Uint8Array(createHmac('sha1', key).update(message).digest())
);

export default nodeHmacSha1;

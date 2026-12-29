import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { BackendError } from '@x-nurse/domain';

const ivLength = 12;
const tagLength = 16;
const keyLength = 32;

export const healthFieldNames = [
  'healthNotes',
  'goals',
  'weight',
  'height',
  'biologicalSex',
  'dateOfBirth',
  'dose',
  'note',
  'photo',
  'labValue',
] as const;

export type HealthField = (typeof healthFieldNames)[number];

export type Envelope = {
  wrappedKey: string;
  fields: Partial<Record<HealthField, string>>;
};

/** Seals bytes with AES-256-GCM; the output carries iv, tag, and data (base64url). */
export function sealBytes(key: Buffer, plaintext: Buffer): string {
  const iv = randomBytes(ivLength);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, data]).toString('base64url');
}

export function openBytes(key: Buffer, sealed: string): Buffer {
  const bytes = Buffer.from(sealed, 'base64url');
  const iv = bytes.subarray(0, ivLength);
  const tag = bytes.subarray(ivLength, ivLength + tagLength);
  const data = bytes.subarray(ivLength + tagLength);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

function masterKey(key: Buffer): Buffer {
  if (key.length !== keyLength) {
    throw new BackendError('internal', 'config.invalid', 'Master key must be 32 bytes');
  }
  return key;
}

export function sealHealth(
  record: Partial<Record<HealthField, string>>,
  key: Buffer,
  existingWrappedKey?: string,
): Envelope {
  const master = masterKey(key);
  const dataKey = existingWrappedKey
    ? openBytes(master, existingWrappedKey)
    : randomBytes(keyLength);
  const wrappedKey = existingWrappedKey ?? sealBytes(master, dataKey);
  const fields = healthFieldNames.reduce<Envelope['fields']>((sealed, name) => {
    const value = record[name];
    if (value === undefined) {
      return sealed;
    }
    return { ...sealed, [name]: sealBytes(dataKey, Buffer.from(value, 'utf8')) };
  }, {});
  return { wrappedKey, fields };
}

export function openHealth(envelope: Envelope, key: Buffer): Partial<Record<HealthField, string>> {
  const dataKey = openBytes(masterKey(key), envelope.wrappedKey);
  return healthFieldNames.reduce<Partial<Record<HealthField, string>>>((opened, name) => {
    const value = envelope.fields[name];
    if (value === undefined) {
      return opened;
    }
    return { ...opened, [name]: openBytes(dataKey, value).toString('utf8') };
  }, {});
}

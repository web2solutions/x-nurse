import { z } from 'zod';

/**
 * Field checks taken from the same Zod schema that publishes the OpenAPI document.
 * The keywords are the data rules of OpenAPI 3.0: type, format, enum, numeric bounds,
 * length, pattern, item counts, uniqueness, and required.
 */

export type FieldSchema = {
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  multipleOf?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  items?: FieldSchema;
  required?: string[];
  properties?: Record<string, FieldSchema>;
  nullable?: boolean;
  anyOf?: FieldSchema[];
};

const formats: Record<string, RegExp> = {
  date: /^\d{4}-\d{2}-\d{2}$/u,
  time: /^([01]\d|2[0-3]):[0-5]\d$/u,
  'date-time': /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/u,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/u,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
  uri: /^[a-z][a-z0-9+.-]*:/iu,
};

/** The JSON Schema of one contract field, as the OpenAPI document publishes it. */
export function fieldSchema(schema: z.ZodType): FieldSchema {
  return z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' }) as FieldSchema;
}

const kindOf = (schema: FieldSchema): string | undefined => {
  if (Array.isArray(schema.type)) {
    return schema.type.find((kind) => kind !== 'null');
  }
  return schema.type;
};

const empty = (value: unknown): boolean => (
  value === undefined || value === null || value === ''
);

function bound(
  value: number,
  limit: number | boolean | undefined,
  exclusiveFlag: number | boolean | undefined,
  side: 'min' | 'max',
): boolean {
  if (typeof limit !== 'number') {
    return true;
  }
  const exclusive = exclusiveFlag === true
    || (typeof exclusiveFlag === 'number' && exclusiveFlag === limit);
  if (side === 'min') {
    return exclusive ? value > limit : value >= limit;
  }
  return exclusive ? value < limit : value <= limit;
}

/** The first rule the value breaks, or null when the field may be sent. */
export function fieldProblem(
  schema: FieldSchema,
  value: unknown,
  required = false,
): string | null {
  if (schema.anyOf && schema.anyOf.length > 0) {
    const failed = schema.anyOf
      .map((part) => fieldProblem(part, value, required))
      .filter((problem) => problem !== null);
    return failed.length === schema.anyOf.length ? failed[0] ?? null : null;
  }
  if (empty(value)) {
    return required ? 'Preencha este campo.' : null;
  }
  if (schema.enum && !schema.enum.some((item) => item === value)) {
    return 'Escolha um valor da lista.';
  }
  const kind = kindOf(schema);
  if (kind === 'string' || typeof value === 'string') {
    if (typeof value !== 'string') {
      return 'Use um texto.';
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      return `Use pelo menos ${schema.minLength} caracteres.`;
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      return `Use no máximo ${schema.maxLength} caracteres.`;
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) {
      return 'O formato deste campo não confere.';
    }
    if (schema.format !== undefined) {
      const rule = formats[schema.format];
      if (rule && !rule.test(value)) {
        return 'O formato deste campo não confere.';
      }
    }
  }
  if (kind === 'number' || kind === 'integer' || typeof value === 'number') {
    const number = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(number)) {
      return 'Use um número.';
    }
    if (kind === 'integer' && !Number.isInteger(number)) {
      return 'Use um número inteiro.';
    }
    if (!bound(number, schema.minimum, schema.exclusiveMinimum, 'min')) {
      return 'O número está abaixo do mínimo.';
    }
    if (typeof schema.exclusiveMinimum === 'number' && number <= schema.exclusiveMinimum) {
      return 'O número está abaixo do mínimo.';
    }
    if (!bound(number, schema.maximum, schema.exclusiveMaximum, 'max')) {
      return 'O número está acima do máximo.';
    }
    if (typeof schema.exclusiveMaximum === 'number' && number >= schema.exclusiveMaximum) {
      return 'O número está acima do máximo.';
    }
    if (schema.multipleOf !== undefined && schema.multipleOf !== 0) {
      const steps = number / schema.multipleOf;
      if (Math.abs(steps - Math.round(steps)) > 1e-8) {
        return 'O número não segue o intervalo pedido.';
      }
    }
  }
  if (kind === 'array' || Array.isArray(value)) {
    if (!Array.isArray(value)) {
      return 'Use uma lista.';
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      return 'A lista está curta demais.';
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      return 'A lista está longa demais.';
    }
    const unique = new Set(value.map((item) => JSON.stringify(item))).size;
    if (schema.uniqueItems && unique !== value.length) {
      return 'A lista repete um valor.';
    }
  }
  return null;
}

/** Checks one property of an object schema. */
export function propertyProblem(
  schema: FieldSchema,
  name: string,
  value: unknown,
): string | null {
  const property = schema.properties?.[name];
  if (!property) {
    return null;
  }
  const nullable = property.nullable === true
    || (Array.isArray(property.type) && property.type.includes('null'))
    || (property.anyOf?.some((part) => part.type === 'null') ?? false);
  const required = (schema.required?.includes(name) ?? false) && !nullable;
  return fieldProblem(property, value, required);
}

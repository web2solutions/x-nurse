import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { fieldProblem, fieldSchema, propertyProblem } from './field-rules';

describe('field rules from the contract schema', () => {
  test('type, length, pattern, and format follow the published schema', () => {
    const email = fieldSchema(z.string().email().max(40));
    expect(fieldProblem(email, 'ana@x.test')).toBeNull();
    expect(fieldProblem(email, 'ana')).not.toBeNull();
    expect(fieldProblem(fieldSchema(z.string().min(2).max(4)), 'a')).not.toBeNull();
    expect(fieldProblem(fieldSchema(z.string().regex(/^[A-Z]+$/u)), 'ab')).not.toBeNull();
    expect(fieldProblem(fieldSchema(z.string().regex(/^\d{4}-\d{2}-\d{2}$/u)), '2026-12-19')).toBeNull();
  });

  test('numbers keep minimum, maximum, exclusive bounds, and multipleOf', () => {
    const whole = fieldSchema(z.number().int().min(1).max(5)
      .multipleOf(1));
    expect(fieldProblem(whole, 3)).toBeNull();
    expect(fieldProblem(whole, 0)).not.toBeNull();
    expect(fieldProblem(whole, 6)).not.toBeNull();
    expect(fieldProblem(whole, 1.5)).not.toBeNull();
    expect(fieldProblem({ type: 'number', exclusiveMinimum: 0, maximum: 2 }, 0)).not.toBeNull();
    expect(fieldProblem({ type: 'number', minimum: 0, exclusiveMaximum: 2 }, 2)).not.toBeNull();
  });

  test('enum, required, and list rules refuse a value the contract refuses', () => {
    expect(fieldProblem({ enum: ['mg', 'mcg'] }, 'g')).not.toBeNull();
    expect(fieldProblem({ type: 'string' }, '', true)).toBe('Preencha este campo.');
    expect(fieldProblem({
      type: 'array', minItems: 1, maxItems: 2, uniqueItems: true,
    }, ['a', 'a'])).not.toBeNull();
    const object = fieldSchema(z.object({ name: z.string().min(1) }));
    expect(propertyProblem(object, 'name', '')).not.toBeNull();
    const optional = fieldSchema(z.object({ email: z.string().max(40).nullable() }));
    expect(propertyProblem(optional, 'email', null)).toBeNull();
  });
});

test('024/FR-006 nullable numbers accept decimal steps and still reject invalid input', () => {
  const schema = { required: ['value'], properties: { value: { type: ['null', 'number'], multipleOf: 0.1 } } };
  expect(propertyProblem(schema, 'value', null)).toBeNull();
  expect(propertyProblem(schema, 'value', '0.3')).toBeNull();
  expect(propertyProblem(schema, 'value', 0.35)).toBe('O número não segue o intervalo pedido.');
  expect(propertyProblem(schema, 'value', 'NaN')).toBe('Use um número.');
  expect(propertyProblem(schema, 'other', true)).toBeNull();
});

test('024/FR-006 text and list errors distinguish type, format and bounds', () => {
  expect(fieldProblem({ type: 'string' }, true)).toBe('Use um texto.');
  expect(fieldProblem({ type: 'string', maxLength: 2 }, 'abc')).toBe('Use no máximo 2 caracteres.');
  expect(fieldProblem({ type: 'string', format: 'time' }, '24:00')).toBe('O formato deste campo não confere.');
  const list = { type: 'array', minItems: 1, maxItems: 2 };
  expect(fieldProblem(list, false)).toBe('Use uma lista.');
  expect(fieldProblem(list, [])).toBe('A lista está curta demais.');
  expect(fieldProblem(list, [1, 2, 3])).toBe('A lista está longa demais.');
  expect(fieldProblem(list, [1, 2])).toBeNull();
});

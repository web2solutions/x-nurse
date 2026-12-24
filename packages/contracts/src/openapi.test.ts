import { describe, expect, it } from 'bun:test';
import { z } from 'zod';
import {
  assertRoutesHaveSchemas,
  routes,
  toOpenApi,
} from './openapi';
import { apiErrorSchema } from './parse-body';

describe('contract suite', () => {
  it('fails if a route has no schema', () => {
    const incomplete = {
      method: 'post' as const,
      path: '/v1/app/example',
      output: z.object({ ok: z.boolean() }),
      error: apiErrorSchema,
    };

    expect(() => toOpenApi([incomplete])).toThrow(
      'Route POST /v1/app/example has no schema: input',
    );
  });

  it('publishes the registered routes', () => {
    expect(() => assertRoutesHaveSchemas(routes)).not.toThrow();
    const document = toOpenApi(routes);
    expect(document.info).toEqual({ title: 'x-nurse', version: '0.0.0' });
    expect(document.paths['/v1/admin/accounts']?.get).toBeDefined();
    expect(document.paths['/v1/admin/catalog']?.post).toBeDefined();
    expect(document.paths['/v1/admin/audit']?.get).toBeDefined();
    expect(document.paths['/v1/admin/payouts']?.post).toBeDefined();
    expect(document.paths['/v1/admin/dashboard']?.get).toBeDefined();
  });

  it('builds the document from the Zod schemas', () => {
    const document = toOpenApi([{
      method: 'post',
      path: '/v1/app/example',
      input: z.object({ amount: z.number() }),
      output: z.object({ id: z.string() }),
      error: apiErrorSchema,
    }]);
    const operation = document.paths['/v1/app/example']?.post;
    const encoded = JSON.stringify(operation);

    expect(encoded).toContain('amount');
    expect(encoded).toContain('id');
    expect(encoded).toContain('fields');
    expect(operation?.responses['400']).toBeDefined();
  });

  it('describes a read input as query parameters', () => {
    const document = toOpenApi([{
      method: 'get',
      path: '/v1/app/example',
      input: z.object({
        member: z.string(),
        note: z.string().optional(),
      }),
      output: z.object({ id: z.string() }),
      error: apiErrorSchema,
    }]);
    const parameters = document.paths['/v1/app/example']?.get?.parameters;

    expect(parameters).toEqual([
      expect.objectContaining({
        name: 'member',
        in: 'query',
        required: true,
      }),
      expect.objectContaining({
        name: 'note',
        in: 'query',
        required: false,
      }),
    ]);
  });

  it('wraps a non-object read input in one query parameter', () => {
    const document = toOpenApi([{
      method: 'get',
      path: '/v1/app/example',
      input: z.string(),
      output: z.object({ id: z.string() }),
      error: apiErrorSchema,
    }]);

    expect(document.paths['/v1/app/example']?.get?.parameters?.[0]?.name).toBe('input');
  });
});

it('024/FR-006 reports every missing route schema at the contract boundary', () => {
  expect(() => assertRoutesHaveSchemas([{ path: '/v1/example', method: 'get' }]))
    .toThrow('Route GET /v1/example has no schema: input, output, error');
});

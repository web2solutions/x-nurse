import { z } from 'zod';

import { adminRoutes } from './admin-routes';
import { customerRoutes } from './customer-routes';

export const httpMethods = ['get', 'post', 'put', 'patch', 'delete'] as const;

export type HttpMethod = (typeof httpMethods)[number];

export type RouteContract = {
  method: HttpMethod;
  path: string;
  input?: z.ZodType;
  output?: z.ZodType;
  error?: z.ZodType;
};

export type CompleteRoute = RouteContract & {
  input: z.ZodType;
  output: z.ZodType;
  error: z.ZodType;
};

type JsonSchema = Record<string, unknown>;

type OpenApiParameter = {
  name: string;
  in: 'query';
  required: boolean;
  schema: JsonSchema;
};

type OpenApiOperation = {
  parameters?: OpenApiParameter[];
  requestBody?: {
    required: true;
    content: {
      'application/json': { schema: JsonSchema };
    };
  };
  responses: {
    200: {
      description: string;
      content: {
        'application/json': { schema: JsonSchema };
      };
    };
    400: {
      description: string;
      content: {
        'application/json': { schema: JsonSchema };
      };
    };
  };
};

export type OpenApiDocument = {
  openapi: '3.1.0';
  info: { title: string; version: string };
  paths: Record<string, Partial<Record<HttpMethod, OpenApiOperation>>>;
};

/** Registered operations. The contract suite fails when one has no schema. */
export const routes: readonly RouteContract[] = [...adminRoutes, ...customerRoutes];

const bodyMethods: readonly HttpMethod[] = ['post', 'put', 'patch'];

function schemaGaps(route: RouteContract): string[] {
  return [
    route.input ? undefined : 'input',
    route.output ? undefined : 'output',
    route.error ? undefined : 'error',
  ].filter((gap): gap is string => gap !== undefined);
}

export function assertRoutesHaveSchemas(routeList: readonly RouteContract[]): void {
  routeList.forEach((route) => {
    const gaps = schemaGaps(route);
    if (gaps.length > 0) {
      throw new Error(
        `Route ${route.method.toUpperCase()} ${route.path} has no schema: ${gaps.join(', ')}`,
      );
    }
  });
}

function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  return z.toJSONSchema(schema, { io, target: 'draft-2020-12' });
}

function isObjectSchema(
  schema: z.ZodType,
): schema is z.ZodType & { shape: Record<string, z.ZodType> } {
  return schema.def.type === 'object';
}

function queryParameters(schema: z.ZodType): OpenApiParameter[] {
  if (!isObjectSchema(schema)) {
    return [{
      name: 'input',
      in: 'query',
      required: true,
      schema: jsonSchema(schema, 'input'),
    }];
  }
  return Object.entries(schema.shape).map(([name, field]) => ({
    name,
    in: 'query' as const,
    required: !field.safeParse(undefined).success,
    schema: jsonSchema(field, 'input'),
  }));
}

function operation(route: CompleteRoute): OpenApiOperation {
  const responses = {
    200: {
      description: 'Success',
      content: {
        'application/json': { schema: jsonSchema(route.output, 'output') },
      },
    },
    400: {
      description: 'Error',
      content: {
        'application/json': { schema: jsonSchema(route.error, 'output') },
      },
    },
  };
  if (bodyMethods.includes(route.method)) {
    return {
      requestBody: {
        required: true,
        content: {
          'application/json': { schema: jsonSchema(route.input, 'input') },
        },
      },
      responses,
    };
  }
  return {
    parameters: queryParameters(route.input),
    responses,
  };
}

function completeRoutes(routeList: readonly RouteContract[]): CompleteRoute[] {
  return routeList.map((route) => {
    const gaps = schemaGaps(route);
    if (gaps.length > 0 || !route.input || !route.output || !route.error) {
      throw new Error(
        `Route ${route.method.toUpperCase()} ${route.path} has no schema: ${gaps.join(', ')}`,
      );
    }
    return {
      method: route.method,
      path: route.path,
      input: route.input,
      output: route.output,
      error: route.error,
    };
  });
}

export function toOpenApi(routeList: readonly RouteContract[]): OpenApiDocument {
  return {
    openapi: '3.1.0',
    info: { title: 'x-nurse', version: '0.0.0' },
    paths: completeRoutes(routeList).reduce<OpenApiDocument['paths']>((paths, route) => {
      const current = paths[route.path] ?? {};
      return {
        ...paths,
        [route.path]: {
          ...current,
          [route.method]: operation(route),
        },
      };
    }, {}),
  };
}

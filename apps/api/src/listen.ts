import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { openHousehold } from '@x-nurse/client';
import CustomerRuntime from './compose-customer';
import {
  ApiRouter,
  type ApiRequest,
  type CustomerActions,
} from './handle';

export const apiPort = 8788;
const maximumBodyBytes = 16_384;

function send(
  response: ServerResponse,
  status: number,
  body: unknown,
  origin: string,
): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'content-type, x-locale',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  });
  response.end(payload);
}

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maximumBodyBytes) {
        reject(new Error('body too large'));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (text === '') {
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          resolve(parsed as Record<string, unknown>);
          return;
        }
      } catch (error) {
        resolve({ invalid: String(error) });
        return;
      }
      resolve({});
    });
    request.on('error', (error) => {
      reject(error);
    });
  });
}

function header(request: IncomingMessage, name: string): string {
  const value = request.headers[name];
  return typeof value === 'string' ? value : '';
}

export function createApiServer(customers: CustomerActions, origin = 'http://127.0.0.1:5176') {
  const session = openHousehold('/sign-in');
  const router = new ApiRouter(customers);
  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (request.method === 'OPTIONS') {
      send(response, 204, {}, origin);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/v1/app/view') {
      send(response, 200, { html: session.html() }, origin);
      return;
    }
    const finish = (status: number, body: unknown) => {
      send(response, status, body, origin);
    };
    readJson(request).then(async (payload) => {
      if (request.method === 'POST' && url.pathname === '/v1/app/act') {
        const name = typeof payload.name === 'string' ? payload.name : '';
        const source = payload.fields;
        const fields: Record<string, string> = {};
        if (source && typeof source === 'object') {
          Object.keys(source as Record<string, unknown>).forEach((key) => {
            const value = (source as Record<string, unknown>)[key];
            if (typeof value === 'string') {
              fields[key] = value;
            }
          });
        }
        const html = await session.act(name, fields);
        finish(200, { html });
        return;
      }
      const audienceHeader = header(request, 'x-audience');
      const audience = audienceHeader === 'admin' || audienceHeader === 'app'
        ? audienceHeader
        : null;
      const locale = header(request, 'x-locale') === 'pt' ? 'pt' : 'en';
      const apiRequest: ApiRequest = {
        method: request.method ?? 'GET',
        path: url.pathname,
        body: payload,
        audience,
        locale,
        now: new Date(),
      };
      const rateKey = request.socket.remoteAddress ?? 'unknown';
      const result = await router.handle(apiRequest, rateKey);
      finish(result.status, result.body);
    }, () => {
      finish(400, { code: 'validation_failed', message: 'invalid', fields: [] });
    });
  });
}

function startMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return 'api failed to start';
  }
  if (error.message.includes('://') || error.message.toLowerCase().includes('password')) {
    return 'api failed to start';
  }
  return error.message;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  CustomerRuntime.open(process.env).then((runtime) => {
    const server = createApiServer(runtime.http, runtime.origin);
    server.listen(apiPort, '127.0.0.1');
    const stop = () => {
      server.close(() => {
        runtime.close().finally(() => {
          process.exit(0);
        });
      });
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }).catch((error: unknown) => {
    process.stderr.write(`${startMessage(error)}\n`);
    process.exit(1);
  });
}

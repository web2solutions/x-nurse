import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';

import { openHousehold } from '@x-nurse/client';

import { handleApi, type ApiRequest } from './handle';

export const apiPort = 8788;

function send(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-audience, x-locale',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  });
  response.end(payload);
}

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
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
        if (parsed && typeof parsed === 'object') {
          resolve(parsed as Record<string, unknown>);
          return;
        }
      } catch (error) {
        resolve({ invalid: String(error) });
        return;
      }
      resolve({});
    });
  });
}

function header(request: IncomingMessage, name: string): string {
  const value = request.headers[name];
  return typeof value === 'string' ? value : '';
}

export function createApiServer() {
  const session = openHousehold('/sign-in');
  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (request.method === 'OPTIONS') {
      send(response, 204, {});
      return;
    }
    if (request.method === 'GET' && url.pathname === '/v1/app/view') {
      send(response, 200, { html: session.html() });
      return;
    }
    const finish = (status: number, body: unknown) => {
      send(response, status, body);
    };
    readJson(request).then((payload) => {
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
        return session.act(name, fields).then((html) => {
          finish(200, { html });
        });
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
      const result = handleApi(apiRequest);
      finish(result.status, result.body);
      return undefined;
    }, () => {
      finish(400, { code: 'validation_failed', message: 'invalid', fields: [] });
    });
  });
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  createApiServer().listen(apiPort, '127.0.0.1');
}

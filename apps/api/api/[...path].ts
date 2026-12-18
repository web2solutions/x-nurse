import type { IncomingMessage, ServerResponse } from 'node:http';
import PreviewServer from '../src/preview-server';

/** Vercel Node function. The listening server in src/serve.ts stays for local development. */
export default function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  return PreviewServer.handle(request, response);
}

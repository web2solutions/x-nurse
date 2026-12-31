// Test-process Google stub (001/AC-001.2, decision 0038). Serves a GIS script and tokeninfo.
// Never imported by runtime apps. The e2e suite starts this process; production talks to Google.
import { createServer } from 'node:http';

const port = Number(process.env.GOOGLE_STUB_PORT ?? '3215');
const clientId = process.env.GOOGLE_CLIENT_ID ?? 'e2e-google-client';

let identity = {
  email: 'e2e-google@example.test',
  subject: 'e2e-google-subject',
  age: 0,
};

const gis = `window.google={accounts:{id:{
  initialize(options){ window.__gis = options; },
  renderButton(parent){
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Continuar com Google';
    button.addEventListener('click', () => {
      window.__gis.callback({ credential: window.__e2eGoogleCredential || 'e2e-google-id-token' });
    });
    parent.append(button);
  }
}}};`;

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`);
  response.setHeader('access-control-allow-origin', '*');
  response.setHeader('access-control-allow-headers', 'content-type');
  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }
  if (request.method === 'POST' && url.pathname === '/identity') {
    const chunks = [];
    request.on('data', (chunk) => { chunks.push(chunk); });
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      identity = {
        email: String(body.email ?? identity.email),
        subject: String(body.subject ?? identity.subject),
        age: Number(body.age ?? 0),
      };
      response.writeHead(204);
      response.end();
    });
    return;
  }
  if (url.pathname === '/gsi/client') {
    response.writeHead(200, { 'content-type': 'application/javascript' });
    response.end(gis);
    return;
  }
  if (url.pathname === '/tokeninfo') {
    const token = url.searchParams.get('id_token');
    const [name, own] = (token ?? '').split('.');
    if (name !== 'e2e-google-id-token') {
      response.writeHead(400, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'invalid_token' }));
      return;
    }
    // A credential that carries its own identity does not touch the shared one.
    const person = own
      ? JSON.parse(Buffer.from(own, 'base64url').toString('utf8'))
      : identity;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({
      aud: clientId,
      iat: String(Math.floor(Date.now() / 1000) - (person.age ?? 0)),
      sub: person.subject,
      email: person.email,
      email_verified: 'true',
    }));
    return;
  }
  response.writeHead(404);
  response.end();
});

server.listen(port, '127.0.0.1');

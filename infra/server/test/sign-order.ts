import {
  createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign,
} from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// 035/AC-017.17 (T-042): stands in for the signature of GitHub in panel-drill.sh only, with a key
// of its own. It writes the public key where the agent reads the ones of GitHub, and answers on
// 127.0.0.1:8099 as the address that gives a job its identity.
const file = '/root/order-key.pem';
if (!existsSync(file)) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
}
const key = createPrivateKey(readFileSync(file));
writeFileSync('/var/lib/xnurse/github-keys.json', JSON.stringify({
  keys: [{ ...createPublicKey(key).export({ format: 'jwk' }), kid: 'drill' }],
}));

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
Bun.serve({
  hostname: '127.0.0.1',
  port: 8099,
  fetch: (request) => {
    const asked = new URL(request.url).searchParams;
    const now = Math.floor(Date.now() / 1000);
    const text = [{ alg: 'RS256', kid: 'drill' }, {
      iss: 'https://token.actions.githubusercontent.com',
      aud: asked.get('audience'),
      repository_id: '1476119336',
      workflow_ref: asked.get('workflow')
        ?? 'web2solutions/x-nurse/.github/workflows/stress.yml@refs/heads/main',
      event_name: 'workflow_dispatch',
      run_id: asked.get('run') ?? '1',
      jti: randomUUID(),
      nbf: now - 5,
      exp: now + 300,
    }].map(encode).join('.');
    return Response.json({ value: `${text}.${sign('RSA-SHA256', Buffer.from(text), key).toString('base64url')}` });
  },
});

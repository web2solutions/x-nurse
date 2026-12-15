import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Device alerts (XNU-62): the e2e push stub serves HTTPS — the web-push sender never talks
// plain HTTP — so the suite generates a self-signed CA:TRUE certificate once and the API
// trusts it through NODE_EXTRA_CA_CERTS. *.pem is gitignored: no key material lands in git,
// and TLS stays fully on (no insecure flags).
export default function ensurePushTls(root) {
  const dir = join(root, 'e2e', 'fixtures', 'push-tls');
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  if (!existsSync(cert) || !existsSync(key)) {
    mkdirSync(dir, { recursive: true });
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-keyout', key, '-out', cert,
      '-days', '3650', '-nodes', '-subj', '/CN=127.0.0.1',
      '-addext', 'subjectAltName=IP:127.0.0.1', '-addext', 'basicConstraints=critical,CA:TRUE',
    ], { stdio: 'ignore' });
  }
  return { cert, key };
}

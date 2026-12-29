import { expect, it } from 'bun:test';
import path from 'node:path';

it('040/FR-007 T-022 refuses invalid nginx CLI JSON without exposing a runtime stack', () => {
  const result = Bun.spawnSync([
    process.execPath, '--no-env-file',
    path.join(import.meta.dir, '../../../infra/server/panel/nginx-apply.ts'), 'apply', '{',
  ], { stdout: 'pipe', stderr: 'pipe' });
  const error = result.stderr.toString();
  expect(result.exitCode).toBe(1);
  expect(result.stdout.toString()).toBe('');
  expect(error).toContain('Os ajustes recebidos não são um JSON válido. Nenhuma alteração foi feita.');
  expect(error).not.toMatch(/SyntaxError|Bun v|\n\s+at /u);
});

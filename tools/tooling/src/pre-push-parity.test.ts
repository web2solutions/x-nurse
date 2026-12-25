import { readFileSync } from 'node:fs';
import { expect, it } from 'bun:test';

it('024/AC-008.1 keeps lint and typecheck on pre-push and leaves coverage to CI', () => {
  const hook = readFileSync('.husky/pre-push', 'utf8');
  ['toolchain:check', 'guard history', 'lint', 'typecheck', 'typecheck:production',
    'typecheck:site', 'secrets'].forEach((command) => {
    expect(hook).toContain(`bun run ${command}`);
  });
  expect(hook).not.toContain('test:coverage');
  const circle = readFileSync('.circleci/pipeline.yml', 'utf8');
  expect(circle).toContain('bun run test:coverage');
});

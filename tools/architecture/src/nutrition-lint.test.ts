import { join, resolve } from 'node:path';
import { describe, expect, test } from 'bun:test';

const root = resolve(import.meta.dir, '../../..');
const screen = join(root, 'apps/web/src/pages/nutrition/notice.tsx');

interface Report { messages: { ruleId: string | null; message: string }[] }

/** The rules a planted text breaks when it is read as a screen of the nutrition area. */
async function broken(text: string): Promise<string[]> {
  const lint = Bun.spawn([
    process.execPath, '--no-env-file', '--preload', './tools/toolchain/runtime.cjs',
    './node_modules/eslint/bin/eslint.js', '--stdin', '--stdin-filename', screen, '--format', 'json',
  ], { cwd: root, stdin: new Blob([text]), stdout: 'pipe' });
  const [report] = JSON.parse(await new Response(lint.stdout).text()) as Report[];
  return report!.messages
    .filter(({ ruleId }) => ruleId === 'no-restricted-syntax' || ruleId === 'no-restricted-imports')
    .map(({ message }) => message);
}

describe('the lint rules of the nutrition area', () => {
  test('029/NFR-004 and 029/NFR-005 example data and color literals fail, and tokens pass', async () => {
    const colors = [
      "export const a = '#0f0';",
      "export const b = 'bg-[#12ab34] p-2';",
      "export const c = 'rgba(0, 0, 0, 0.4)';",
      "export const d = 'hover:text-emerald-500';",
      // eslint-disable-next-line no-template-curly-in-string
      'export const e = (n: number) => `oklch(0.7 0.1 ${n})`;',
    ];
    const allowed = "export const f = ['bg-primary/10', '#exames', 'var(--color-primary)'];";
    const loop = 'export function g(list: string[]) { for (const one of list) { one.trim(); } }';
    const found = await broken([
      "import { foods } from '@x-nurse/fixtures';", ...colors, allowed, loop, 'export { foods };',
    ].join('\n'));
    expect(found).toHaveLength(colors.length + 2);
    expect(found[0]).toContain('029/NFR-004');
    found.slice(1, -1).forEach((message) => expect(message).toContain('029/NFR-005'));
    // The rules of the whole repository still apply here.
    expect(found.at(-1)).toContain('iterators/generators');
  });
});

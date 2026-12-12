import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { checkShell } from './a11y';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('backoffice shell accessibility', () => {
  it('passes the automated WCAG 2.1 AA checks for the shell', () => {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(checkShell(html)).toEqual([]);
    const named = '<html lang="en"><title>Desk</title><main></main><button>Sign in</button><img alt="mark">';
    expect(checkShell(named)).toEqual([]);
    expect(checkShell(`${named}<img>`)).toEqual(['1.1.1']);
    expect(checkShell('<html lang="en"><title>Desk</title><main></main>')).toEqual(['4.1.2']);
    expect(checkShell('<html><title></title><button></button></html>')).toEqual([
      '3.1.1',
      '2.4.2',
      '1.3.1',
      '4.1.2',
    ]);
  });
});

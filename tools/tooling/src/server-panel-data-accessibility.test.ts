import { expect, it } from 'bun:test';
import { fileURLToPath } from 'node:url';
import DataTool from '../../../infra/server/panel/data-tool.ts';

const vendor = `<!doctype html><html lang="en"><head><title>pg-view</title><style>
.overflow-auto{overflow:auto}.pane{width:180px;height:60px}.large{width:400px;height:200px}
</style></head><body>
<div id="filter"><button id="column" role="combobox" aria-expanded="false"><span>id</span></button>
<button role="combobox" aria-label="Filter operator">=</button><input placeholder="Value..."></div>
<button id="schema" role="combobox">public</button>
<div><button id="named" role="combobox" aria-label="Existing column">id</button>
<input placeholder="Value..."></div>
<div id="results" class="min-h-0 flex-1 overflow-auto pane"><div class="large">Rows</div></div>
<div id="preserved" class="min-h-0 flex-1 overflow-auto pane" role="log" aria-label="Existing results" tabindex="3"><div class="large">Rows</div></div>
<div id="resize" class="min-h-0 flex-1 overflow-auto" style="height:50vh;width:180px"><div style="height:200px">Rows</div></div>
</body></html>`;

it('040/NFR-002 T-021 adapts actual DataTool HTML without widening its session or iframe boundary', async () => {
  const built = await Bun.build({
    entrypoints: [fileURLToPath(new URL('../../../infra/server/panel/data-tool.ts', import.meta.url))],
    target: 'bun',
    minify: { syntax: true },
  });
  const compiled = built.outputs[0];
  if (!built.success || !compiled) throw new Error('The real DataTool production bundle must build.');
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(await compiled.text()).toString('base64')}`;
  const bundled = await import(moduleUrl) as { default: typeof DataTool };
  const BundledTool = bundled.default;
  let live = true;
  const upstream: string[] = [];
  const origin = 'https://painel.example.test';
  const tool = new BundledTool({
    origin,
    open: (token) => live && token === 'owner-session',
    ask: async (target) => {
      upstream.push(target);
      return target.endsWith('/api/connect/env') ? new Response('') : new Response(vendor, {
        headers: { 'content-type': 'text/html', 'set-cookie': 'pg-session=private; HttpOnly' },
      });
    },
  });
  const delegate = await tool.begin('owner-session');
  const first = await tool.fetch(new Request(`${origin}${delegate}`));
  expect(first.status).toBe(302);
  expect(first.headers.get('location')).toBe(`${delegate}dashboard`);
  const response = await tool.fetch(new Request(`${origin}${delegate}dashboard`));
  const policy = response.headers.get('content-security-policy') ?? '';
  expect(policy).toContain('sandbox allow-scripts allow-forms allow-downloads;');
  expect(policy).not.toContain('allow-same-origin');
  expect(policy).toContain(`connect-src ${origin}${delegate};`);
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(response.headers.get('access-control-allow-headers')).toBe('content-type, accept');
  const html = await response.text();
  expect(html.slice(html.indexOf('<body>'))).toBe(vendor.slice(vendor.indexOf('<body>')));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map((match) => match[1]!);
  expect(scripts).toHaveLength(2);
  const adapter = scripts[1]!;
  expect(adapter).toContain('Filter column');
  expect(adapter).toContain('Data grid');
  expect(adapter).toContain('Previous page');
  expect(adapter).toContain('Next page');
  expect(adapter).toContain('MutationObserver');
  expect(adapter).toContain('ResizeObserver');
  const parser = new Bun.Transpiler({ loader: 'js' });
  scripts.forEach((script) => expect(() => parser.transformSync(script)).not.toThrow());
  const preflight = await tool.fetch(new Request(`${origin}${delegate}`, { method: 'OPTIONS' }));
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('access-control-allow-origin')).toBe('null');
  live = false;
  expect((await tool.fetch(new Request(`${origin}${delegate}`))).status).toBe(404);
  expect((await tool.fetch(new Request(`${origin}/dados/${'0'.repeat(48)}/`))).status).toBe(404);
  expect(upstream.every((target) => target.startsWith('/dados/'))).toBe(true);
}, 30_000);

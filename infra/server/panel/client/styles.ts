import type * as TailwindNode from '@tailwindcss/node';
import type * as TailwindScanner from '@tailwindcss/oxide';
import { createRequire } from 'node:module';
import path from 'node:path';

// 040/FR-023: writes the one file of styles of the panel. The setup runs it, as
// `styles.ts OUTPUT PACKAGES`. The packages have a native part, so they load from PACKAGES:
// a server may refuse to run a file of the copy in /tmp. The command line of Tailwind is not used,
// because it brings a file watcher that has an installation script.
const [output, packages] = process.argv.slice(2);
if (!output || !packages) throw new Error('usage: styles.ts OUTPUT PACKAGES');

const load = createRequire(path.join(path.resolve(packages), 'package.json'));
const { compile, optimize } = load('@tailwindcss/node') as typeof TailwindNode;
const { Scanner } = load('@tailwindcss/oxide') as typeof TailwindScanner;

const base = import.meta.dir;
const from = path.join(base, 'painel.css');
const compiler = await compile(await Bun.file(from).text(), {
  base, from, shouldRewriteUrls: true, onDependency: () => {},
});
const { root } = compiler;
const own = root === 'none' ? [] : [{ ...(root ?? { base, pattern: '**/*' }), negated: false }];
const { code } = optimize(
  compiler.build(new Scanner({ sources: [...own, ...compiler.sources] }).scan()),
  { file: from, minify: true },
);
await Bun.write(output, code);

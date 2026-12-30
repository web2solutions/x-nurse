// Builds the prototype into one file: `bun docs/layouts/home-hero-v1/build.mts <output.html>`.
import { join } from 'node:path';

const here = import.meta.dir;
const result = await Bun.build({ entrypoints: [join(here, 'hero.mts')], target: 'browser', minify: true });
if (!result.success) throw new AggregateError(result.logs, 'build failed');
const script = (await result.outputs[0]!.text()).replaceAll('</script', '<\\/script');
const font = async (family: string, weight: number, file: string) => {
  const bytes = await Bun.file(join(here, '../../../apps/site/src/assets/fonts', file)).bytes();
  return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/ttf;base64,${bytes.toBase64()})}`;
};
const fonts = await Promise.all([font('Inter', 400, 'inter-400.ttf'), font('Inter', 600, 'inter-600.ttf'), font('Orbitron', 700, 'orbitron-700.ttf')]);
const page = await Bun.file(join(here, 'page.html')).text();
const target = process.argv[2] ?? join(here, 'home-hero-v1.html');
await Bun.write(target, page.replace('/*FONTS*/', () => fonts.join('')).replace('/*SCRIPT*/', () => script));
process.stdout.write(`${target} ${Math.round(script.length / 1024)} KB of script\n`);

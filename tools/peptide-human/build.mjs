import { fileURLToPath, pathToFileURL } from 'node:url';

const mitTerms = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.`;

/** Builds the retained visual renderer with the same pinned Three.js as the product. */
class PeptideHumanBuild {
  constructor(root = fileURLToPath(new URL('../../', import.meta.url))) {
    this.root = root;
  }

  async execute() {
    const root = this.root;
    const license = await this.readLicense();
    const sourceRoot = `${root}/tools/peptide-human/source`;
    const names = [...new Bun.Glob('**/*.mjs').scanSync({ cwd: sourceRoot })].sort();
    const fingerprint = new Bun.CryptoHasher('sha256');
    for (const name of names) {
      fingerprint.update(name).update(await Bun.file(`${sourceRoot}/${name}`).arrayBuffer());
    }
    const buildId = fingerprint.digest('hex');
    const result = await Bun.build({
      entrypoints: [`${root}/tools/peptide-human/source/viewer.mjs`],
      outdir: `${root}/apps/site/public/peptide-human/v39`,
      naming: 'runtime.js',
      target: 'browser',
      format: 'esm',
      minify: true,
      sourcemap: 'none',
      plugins: [{
        name: 'project-three',
        setup(build) {
          build.onResolve({ filter: /^three(?:\/|$)/u }, (args) => ({
            path: Bun.resolveSync(args.path, `${root}/packages/ui`),
          }));
        },
      }, {
        name: 'human-product-build',
        setup(build) {
          build.onResolve({ filter: /^human-product-build$/u }, () => ({
            path: 'id', namespace: 'human-product-build',
          }));
          build.onLoad({ filter: /.*/u, namespace: 'human-product-build' }, () => ({
            contents: `export default ${JSON.stringify(buildId)};`, loader: 'js',
          }));
        },
      }],
    });
    if (!result.success) throw new AggregateError(result.logs);
    await Bun.write(`${root}/apps/site/public/peptide-human/v39/THREE-LICENSE.txt`, license);
    await Bun.write(`${root}/apps/site/public/peptide-human/v39/product-build.json`,
      JSON.stringify({ build: buildId, createdAt: new Date().toISOString() }, null, 2));
    process.stdout.write(`Built peptide human runtime (${result.outputs[0].size} bytes; ${buildId}).\n`);
  }

  async readLicense() {
    const entry = Bun.resolveSync('three', `${this.root}/packages/ui`);
    const file = Bun.file(new URL('../LICENSE', pathToFileURL(entry)));
    if (!await file.exists()) throw new Error('The pinned Three.js MIT license is missing.');
    const license = await file.text();
    const normalize = (value) => value.replace(/\s+/gu, ' ').trim();
    const header = /^The MIT License\s+Copyright © \d{4}(?:-\d{4})? three\.js authors\s+/u;
    if (!header.test(license) || normalize(license.replace(header, '')) !== normalize(mitTerms)) {
      throw new Error('The pinned Three.js MIT license is invalid or incomplete.');
    }
    return license;
  }
}

await new PeptideHumanBuild().execute();

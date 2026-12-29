import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { SaxesParser } from 'saxes';
import Selection from '../../affected/src/selection.ts';

type Failure = {
  file: string;
  id: string;
  status?: 'failed' | 'error';
  line: number | undefined;
  column: number | undefined;
  depth: number;
};

/** 024/FR-013: identifiers only; arbitrary JUnit text never crosses the log boundary. */
export default class JunitFailures {
  private readonly files: Set<string>;

  private readonly root: string;

  private readonly directory: string;

  constructor(root: string) {
    this.root = realpathSync(root);
    this.directory = path.resolve(root);
    this.files = new Set(new Selection(root).inventory());
  }

  private file(input: string | undefined): string | undefined {
    if (!input || input.split('/').includes('..')) return undefined;
    const relative = path.relative(this.directory, path.resolve(this.directory, input));
    if (!/^(apps|packages|tools)\/[a-zA-Z0-9_./-]+\.test\.tsx?$/u.test(relative)
      || !this.files.has(relative)) return undefined;
    try {
      return realpathSync(path.join(this.root, relative)) === path.join(this.root, relative)
        ? relative : undefined;
    } catch { return undefined; }
  }

  private static location(value: string | undefined): number | undefined {
    return value && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : undefined;
  }

  lines(xml: string): string[] {
    const parser = new SaxesParser({ xmlns: false });
    const stack: string[] = [];
    const failures: Failure[] = [];
    let current: Failure | undefined;
    let invalid = false;
    parser.on('error', () => { invalid = true; });
    parser.on('doctype', () => { invalid = true; });
    parser.on('opentag', ({ name, attributes }) => {
      const parent = stack.at(-1);
      const suiteContext = stack.length > 0 && stack.every((ancestor, index) => (
        ancestor === 'testsuite' || (index === 0 && ancestor === 'testsuites')
      ));
      stack.push(name);
      if (name === 'testcase') {
        if (current) invalid = true;
        const file = this.file(attributes.file);
        const title = attributes.name;
        const context = attributes.classname ? `${attributes.classname}\0` : '';
        current = file && title && parent === 'testsuite' && suiteContext ? {
          file,
          id: createHash('sha256').update(`${file}\0${context}${title}`).digest('hex'),
          line: JunitFailures.location(attributes.line),
          column: JunitFailures.location(attributes.column),
          depth: stack.length,
        } : undefined;
      } else if (current && stack.length === current.depth + 1
        && (name === 'failure' || name === 'error')) {
        current.status = name === 'failure' ? 'failed' : 'error';
      }
    });
    parser.on('closetag', ({ name }) => {
      if (name === 'testcase' && current?.depth === stack.length) {
        if (current.status) failures.push(current);
        current = undefined;
      }
      stack.pop();
    });
    try { parser.write(xml).close(); } catch { invalid = true; }
    return invalid ? [] : failures.map((row) => [
      'JUnit failure:', row.file, row.id, row.status,
      ...(row.line ? [`line=${row.line}`] : []),
      ...(row.column ? [`column=${row.column}`] : []),
    ].join(' '));
  }
}

if (import.meta.main) {
  try {
    const report = process.argv[2];
    if (report) {
      const lines = new JunitFailures(process.cwd()).lines(readFileSync(report, 'utf8'));
      if (lines.length) process.stdout.write(`${lines.join('\n')}\n`);
    }
  } catch {
    // Diagnostic failure must expose no parser text and must not replace the suite's status.
  }
}

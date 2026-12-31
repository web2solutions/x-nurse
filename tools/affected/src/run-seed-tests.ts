import EngineeringProcess from '../../tooling/engineering-process.mjs';
import SeedTests from './seed-tests.ts';
import Selection from './selection.ts';

const COMMANDS = { main: 'e2e', 'guide-seed': 'e2e:guide-seed', 'catalog-ac': 'e2e:catalog-ac' };

/** 026/FR-014. Runs only the tests of the committed seeds: unit files, or browser suites. */
export default class RunSeedTests {
  constructor(
    private readonly root: string,
    private readonly tooling: Pick<EngineeringProcess, 'step'>,
    private readonly environment: NodeJS.ProcessEnv = process.env,
  ) {}

  execute(mode: string): void {
    if (mode === 'unit') this.unit();
    else if (mode === 'browser') this.browser();
    else throw new Error('Expected unit or browser.');
  }

  private unit(): void {
    const files = new Selection(this.root).inventory().filter((file) => SeedTests.unit(file));
    if (!files.length) throw new Error('No seed test was found.');
    this.tooling.step(['test', '--isolate', '--parallel=4', '--timeout=120000',
      ...files.map((file) => `./${file}`)]);
  }

  private browser(): void {
    const environment = { ...this.environment, XNU_SEED_TESTS: '1' };
    Object.entries(SeedTests.suites).forEach(([suite, files]) => {
      const command = COMMANDS[suite as keyof typeof COMMANDS];
      // Each test loads a catalog, and a development site compiles each page on its first visit.
      const options = suite === 'main' ? ['--project=chromium', '--workers=1'] : [];
      this.tooling.step(['run', command, ...options, ...files], environment);
    });
  }
}

if (import.meta.main) {
  new RunSeedTests(process.cwd(), new EngineeringProcess(process.cwd())).execute(process.argv[2] ?? '');
}

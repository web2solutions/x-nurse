import {
  createSequelize, glossarySeedFile, ImportGlossaryCli, ImportGuidesCli,
  peptideGuideSeedFile, peptideInsightsSeedFile, peptideVialSeedFile,
} from '@x-nurse/adapters';
import type { Env } from './api-config';
import type { OpenDatabase } from './application';
import SeedImportFailure from './seed-import-failure';

/** Guides and the in-house glossary (XNU-154), matched by slug: a second run changes nothing. */
export default class SeedImport {
  readonly #env: Env;

  readonly #open: OpenDatabase;

  constructor(env: Env, open: OpenDatabase = createSequelize) {
    this.#env = env;
    this.#open = open;
  }

  async run(): Promise<void> {
    if (this.#env.GUIDE_SEED === 'off') {
      return;
    }
    SeedImport.#accept(await new ImportGuidesCli(this.#open).run(
      this.#env,
      peptideGuideSeedFile,
      peptideInsightsSeedFile,
      peptideVialSeedFile,
    ));
    SeedImport.#accept(
      await new ImportGlossaryCli(this.#open).run(this.#env, glossarySeedFile),
    );
  }

  static #accept(result: { code: number; out: string }): void {
    if (result.code !== 0) {
      throw new SeedImportFailure(result.code, result.out);
    }
  }
}

/** The import refused the seed. The message is the text the operator reads. */
export default class SeedImportFailure extends Error {
  readonly code: number;

  constructor(code: number, out: string) {
    super(out);
    this.code = code;
  }
}

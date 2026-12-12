export default class OptionalEnvLoader {
  constructor(environment?: { loadEnvFile(path: string): unknown }, exists?: (path: string) => boolean);
  load(file?: string): void;
}

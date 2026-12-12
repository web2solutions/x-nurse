import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The explicitly selected file is optional; inherited environment values always win. */
export default class OptionalEnvLoader {
  constructor(environment = process, exists = existsSync) {
    this.environment = environment;
    this.exists = exists;
  }

  load(file = fileURLToPath(new URL('../../.env', import.meta.url))) {
    if (this.exists(file)) this.environment.loadEnvFile(file);
  }
}

new OptionalEnvLoader().load();

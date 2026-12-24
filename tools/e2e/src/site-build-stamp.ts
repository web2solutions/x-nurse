import {
  existsSync, mkdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';

export type SiteBuildOrigins = {
  api: string;
  web: string;
  site: string;
  backoffice: string;
};

const originKeys = ['api', 'web', 'site', 'backoffice'] as const;

function readOrigins(text: string, buildId: string): SiteBuildOrigins {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Site build stamp is malformed.');
  }
  const record = parsed as Record<string, unknown>;
  if (record.buildId !== buildId) throw new Error('Site build stamp belongs to a different build.');
  const origins = {
    api: record.api,
    web: record.web,
    site: record.site,
    backoffice: record.backoffice,
  };
  if (originKeys.some((key) => typeof origins[key] !== 'string')) {
    throw new Error('Site build stamp is malformed.');
  }
  return origins as SiteBuildOrigins;
}

/** Records the public origins compiled into a production site build (024/FR-005). */
export default class SiteBuildStamp {
  constructor(private readonly root: string) {}

  write(origins: SiteBuildOrigins): void {
    const file = this.file();
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ ...origins, buildId: this.buildId() }, null, 2)}\n`);
  }

  assertMatch(origins: SiteBuildOrigins): void {
    const file = this.file();
    if (!existsSync(file)) {
      throw new Error(`Site build stamp missing: ${file}. Rebuild the public site for these origins.`);
    }
    const stamped = readOrigins(readFileSync(file, 'utf8'), this.buildId());
    originKeys.forEach((key) => {
      if (stamped[key] !== origins[key]) {
        throw new Error(
          `Site build origins do not match this suite: ${key} stamped ${stamped[key]} `
          + `but the suite uses ${origins[key]}.`,
        );
      }
    });
  }

  private buildId(): string {
    const id = readFileSync(path.join(this.root, 'apps/site/.next/BUILD_ID'), 'utf8').trim();
    if (!id) throw new Error('Empty Next build ID.');
    return id;
  }

  private file(): string {
    return path.join(this.root, 'apps/site/.next/xnu-build-origins.json');
  }
}

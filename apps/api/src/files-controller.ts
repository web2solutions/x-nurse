import type { ApiRequest, ApiResponse } from './router';

const notFound = (): ApiResponse => ({ status: 404, body: { code: 'not_found', fields: [] } });

/** The sealed file bytes of a group, opened (decision 0023). */
interface FileDownloads {
  readFile(groupId: string, id: string): Promise<{ contentType: string; bytes: Buffer } | null>;
}

/** Verifies the signed download grant of decision 0023. */
interface GrantCheck {
  verify(token: string, fileId: string): { groupId: string } | null;
}

/**
 * The file download of 012/FR-012 and FR-020 (decision 0023): no session; the grant in the query
 * is the authorization. A wrong, expired, or foreign grant reads exactly like a missing file, so
 * the route reveals nothing about what exists.
 */
export default class FilesController {
  readonly #files: FileDownloads;

  readonly #grants: GrantCheck;

  constructor(files: FileDownloads, grants: GrantCheck) {
    this.#files = files;
    this.#grants = grants;
  }

  async download(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    const grant = this.#grants.verify(request.query.get('grant') ?? '', id);
    if (!grant) {
      return notFound();
    }
    const file = await this.#files.readFile(grant.groupId, id);
    if (!file) {
      return notFound();
    }
    return {
      status: 200,
      body: file.bytes,
      headers: {
        'content-type': file.contentType,
        'content-length': String(file.bytes.length),
        'content-disposition': 'inline',
      },
    };
  }
}

/** A refused API call: the HTTP status and the stable error code of 002/FR-023. */
export default class ApiFailure extends Error {
  readonly status: number;

  readonly code: string;

  readonly fields: string[];

  constructor(status: number, code: string, fields: string[]) {
    super(`API answered ${status} ${code}`);
    this.name = 'ApiFailure';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

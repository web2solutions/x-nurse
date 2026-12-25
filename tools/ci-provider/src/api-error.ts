/** An answer the caller did not expect. The message never carries the credential or the body. */
export default class ApiError extends Error {
  constructor(readonly status: number, method: string, route: string) {
    super(`${method} ${route} answered HTTP ${status}.`);
  }
}

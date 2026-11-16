/** An error whose message is safe to show to the user, with its HTTP status. */
export class HttpError extends Error {
  constructor(public status: 400 | 404 | 409 | 502, message: string) {
    super(message);
  }
}

export const badRequest = (m: string) => new HttpError(400, m);
export const notFound = (m: string) => new HttpError(404, m);
export const conflict = (m: string) => new HttpError(409, m);
/** AI or job-post fetching failed. */
export const upstream = (m: string) => new HttpError(502, m);

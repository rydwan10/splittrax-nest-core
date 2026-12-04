/**
 * Mirrors monetrax-nest-core's `HttpResponseWrapper<T>`, which is what the
 * Flutter `ApiClient` decodes:
 * `{ statusCode, message, error, errorCode, validationErrors, data }`.
 */
export interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  error: string | null;
  errorCode: string | null;
  validationErrors: unknown;
  data: T | null;
}

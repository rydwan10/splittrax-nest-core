import { HttpException } from '@nestjs/common';

/**
 * Domain error with a stable, machine-readable `errorCode` that the Flutter
 * app maps to its own exceptions (e.g. `INVITE_EXPIRED` ->
 * `InviteExpiredException`).
 */
export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly errorCode: string,
    message: string,
  ) {
    super({ message, errorCode }, status);
  }
}

export const notFound = (errorCode: string, message: string) =>
  new ApiError(404, errorCode, message);

/** The caller is in the trip but may not do this (see `TripAccessService`). */
export const forbidden = (message = "You can't do that in this trip") =>
  new ApiError(403, 'FORBIDDEN_ACTION', message);

export const conflict = (errorCode: string, message: string) =>
  new ApiError(409, errorCode, message);

/** The request is well-formed but breaks a business rule. */
export const unprocessable = (errorCode: string, message: string) =>
  new ApiError(422, errorCode, message);

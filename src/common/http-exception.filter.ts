import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { STATUS_CODES } from 'node:http';
import type { ApiEnvelope } from './http-response.js';

/** Turns every error into the shared envelope with `data: null`. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    let status = 500;
    let message = 'Internal server error';
    let errorCode = 'INTERNAL_ERROR';
    let validationErrors: unknown = null;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        errorCode = `HTTP_${status}`;
      } else {
        const b = body as Record<string, unknown>;
        message = Array.isArray(b.message)
          ? b.message.join('; ')
          : typeof b.message === 'string'
            ? b.message
            : exception.message;
        errorCode =
          typeof b.errorCode === 'string' ? b.errorCode : `HTTP_${status}`;
        validationErrors = b.validationErrors ?? null;
      }
    } else {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const envelope: ApiEnvelope<null> = {
      statusCode: status,
      message,
      error: STATUS_CODES[status] ?? null,
      errorCode,
      validationErrors,
      data: null,
    };
    res.status(status).json(envelope);
  }
}

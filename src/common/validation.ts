import { HttpException, HttpStatus } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

export interface FieldError {
  field: string;
  messages: string[];
}

/** Flattens nested class-validator errors into `items.0.price`-style paths. */
export function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): FieldError[] {
  const out: FieldError[] = [];
  for (const e of errors) {
    const field = parent ? `${parent}.${e.property}` : e.property;
    if (e.constraints) {
      out.push({ field, messages: Object.values(e.constraints) });
    }
    if (e.children?.length) {
      out.push(...flattenValidationErrors(e.children, field));
    }
  }
  return out;
}

export class ValidationFailedException extends HttpException {
  constructor(validationErrors: FieldError[]) {
    super(
      {
        message: 'Validation failed',
        errorCode: 'VALIDATION_ERROR',
        validationErrors,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

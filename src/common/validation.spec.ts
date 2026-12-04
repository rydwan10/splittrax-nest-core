import type { ValidationError } from 'class-validator';
import { flattenValidationErrors } from './validation.js';

const err = (
  property: string,
  constraints?: Record<string, string>,
  children?: ValidationError[],
): ValidationError => ({ property, constraints, children }) as ValidationError;

describe('flattenValidationErrors', () => {
  it('returns one entry per failing field', () => {
    expect(
      flattenValidationErrors([
        err('name', { isNotEmpty: 'name should not be empty', maxLength: 'too long' }),
      ]),
    ).toEqual([{ field: 'name', messages: ['name should not be empty', 'too long'] }]);
  });

  it('builds dotted paths for nested errors', () => {
    const nested = err('items', undefined, [
      err('0', undefined, [err('price', { isInt: 'price must be an integer' })]),
    ]);
    expect(flattenValidationErrors([nested])).toEqual([
      { field: 'items.0.price', messages: ['price must be an integer'] },
    ]);
  });

  it('is empty for no errors', () => {
    expect(flattenValidationErrors([])).toEqual([]);
  });
});

import { type ExecutionContext, createParamDecorator } from '@nestjs/common';

/**
 * MOCK AUTH. There is no sign-in yet: the caller is whoever the optional
 * `x-mock-user-id` header names, defaulting to the seeded "me" user. Replace
 * with the real JWT guard (monetrax-nest-core's `JwtAuthGuard`) when the
 * module moves there.
 */
export const MOCK_USER_HEADER = 'x-mock-user-id';
export const DEFAULT_MOCK_USER_ID = 'user-me';

export const CurrentUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const header = req.headers[MOCK_USER_HEADER];
    const value = Array.isArray(header) ? header[0] : header;
    return value?.trim() || DEFAULT_MOCK_USER_ID;
  },
);

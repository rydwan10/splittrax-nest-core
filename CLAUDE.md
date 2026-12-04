@AGENTS.md

# SplitTrax backend (mock)

Mock REST API for the SplitTrax Flutter app (`../splittrax-flutter`). It returns realistic data from an in-memory store seeded on boot, so the app can be wired to a server before real persistence exists. **There is no database and no real auth.** Restarting resets all data.

Sibling projects: `../monetrax-nest-core` (the real NestJS backend this module will move into), `../splittrax-flutter` (the client).

## Commands

```bash
npm install
npm run start:dev      # watch mode on PORT (default 3000), prefix /api/v1
npm test               # unit tests (src/**/*.spec.ts)
npm run test:e2e       # HTTP tests (test/*.e2e-spec.ts)
npm run test:all       # both
npm run lint           # oxlint, type-aware
npm run build
```

Run a single test file with `npx vitest run src/expenses/expenses.service.spec.ts`, or one test with `-t "<name>"`.

## Contract rules (the Flutter app depends on these)

- Every response uses the envelope `{ statusCode, message, error, errorCode, validationErrors, data }` (mirrors monetrax-nest-core's `HttpResponseWrapper`). Success sets `data`; errors set `data: null` and a stable `errorCode`. Never return a raw body or an empty 204: the Dart `ApiClient` always JSON-decodes.
- Route shapes and the planned endpoints are documented in the Flutter `*_remote_datasource.dart` files. Keep them in sync: if you change a route or JSON field here, update those stubs.
- JSON field names match the Dart entities. `isMe` on members is computed per caller, never stored.
- Money is integer IDR. Dates are ISO 8601 strings.
- Ledger rows are voided, not deleted (`voidedAt`, `voidedByMemberId`, `voidReason`); balances ignore voided rows. Only *canceled* is a stored trip status; the rest is derived by the client. The `DELETE` expense route still exists because the Flutter stub has it.
- The admin of a trip is `createdByMemberId`. The permission and error-order rules mirror the Flutter `TripPermissions` and the use cases in `trips/domain/usecases` (for example cancel on an already canceled trip is `403`, rejoin checks `TRIP_CANCELED` before permissions). Change both sides together.
- Business-rule failures are `422` (or `409`/`410`/`404` where noted in the README) with an `errorCode` the app maps to its own exceptions. Use `ApiError` from `src/common/api-error.ts`.

## Layout

- `src/mock/`: the store (`MockStore`), seed data, serializers, and the shared `TripAccessService` / `ActivityLogger` (global `CoreModule`).
- `src/<feature>/`: `trips` (+ members), `invites`, `expenses`, `settlements`, `places` (saved picks only), `activity`. Each has a controller, service, DTOs, and a `*.service.spec.ts`.
- `src/common/`: envelope interceptor, exception filter, validation, `ApiError`, the mock-auth decorator, `money-allocator.ts` (the rounding rule: reference implementation and the share bounds the server enforces) and `dto/reason.dto.ts`.
- `src/app.setup.ts`: global prefix, `ValidationPipe`, filter, interceptor. Used by both `main.ts` and the e2e tests, so tests run the real pipeline.
- `test/`: e2e specs and `support/` helpers (`createHarness` for unit tests, `createTestApp` for e2e).

## Conventions

- ESM: relative imports end in `.js`. Tests are Vitest (`vi.fn()`, not `jest.fn()`).
- Validation is class-validator DTOs via the global `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`, so unknown properties are a 400).
- Every state-changing service writes an activity entry through `ActivityLogger` after the change succeeds, and validates before mutating anything.
- Every new endpoint needs: a service unit test (happy path, each business rule, non-member access) and an e2e assertion on status code, envelope and `errorCode`.
- Mock auth: the caller is the `x-mock-user-id` header (default `user-me`). Non-members always get `404 TRIP_NOT_FOUND`, never 403, so ids can't be probed. A member who lacks permission gets `403 FORBIDDEN_ACTION`.

## Moving to the real backend

1. Replace `MockStore` with repositories on the real database; the services already hold all business rules.
2. Replace `CurrentUserId` with `JwtAuthGuard` + the user from the token.
3. Keep the envelope, routes and error codes unchanged so the Flutter app needs no changes beyond wiring its remote datasources.

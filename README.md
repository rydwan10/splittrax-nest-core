# splittrax-nest-core

Mock backend for **SplitTrax**, the trip expense splitter. Serves realistic data from an in-memory store so the Flutter app (`../splittrax-flutter`) can be wired to an API before real persistence and auth exist.

- NestJS 12, TypeScript, ESM, Vitest, Oxlint
- Base URL: `http://localhost:3000/api/v1` (set `API_BASE_URL` to this in the Flutter app)
- State resets on every restart. No database.

```bash
npm install
npm run start:dev
curl localhost:3000/api/v1/health
```

Flutter: `flutter run --dart-define=API_BASE_URL=http://localhost:3000/api/v1`
(Android emulator: use `http://10.0.2.2:3000/api/v1`.)

## Mock auth

There is no sign-in. The caller is the `x-mock-user-id` header, defaulting to `user-me` (the owner of the seeded trips). Use other ids to act as someone else, for example to claim an invite.

| User | Is |
| --- | --- |
| `user-me` (default) | Rydwan, admin (creator) of "Trip to Bali", "Weekend in Bandung" and "Lombok Getaway" |
| `user-alya` | Alya, a claimed member of Bali |
| `user-other` | Stranger, owner of a trip `user-me` cannot see |
| anything else | An account with no trips (use it to claim an invite) |

## Seed data

- **Trip to Bali** (`00000000-0000-4000-8000-000000000001`): Rydwan, Farhan, Alya, Dika; four expenses (equal, custom, equal, by-item), one settlement, two saved places, and a pending invite for Farhan with code `FARHAN23`.
- **Weekend in Bandung**: Rydwan and Bima, one expense.
- **Lombok Getaway** (canceled, the negative cases in one trip): Rydwan (admin), Sasha, and Tomi, who left. A hotel deposit that still counts, a duplicate deposit that was voided, a payment that was voided, and a balance nobody has settled.
- A third trip that belongs to `user-other`.

Fixed ids are exported from `src/mock/seed.ts` (`SEED_IDS`).

## Response format

Every response, success or error, is wrapped like monetrax-nest-core:

```json
{ "statusCode": 200, "message": "OK", "error": null, "errorCode": null, "validationErrors": null, "data": {} }
```

Errors set `data: null` and a stable `errorCode`. Validation failures are `400` with `validationErrors: [{ field, messages[] }]` (nested fields use dotted paths such as `items.0.price`). Unknown request properties are rejected.

## Endpoints

All under `/api/v1`. Money is whole IDR. Ids are UUIDs. Non-members get `404 TRIP_NOT_FOUND` for any trip route.

| Method and path | Purpose | Success |
| --- | --- | --- |
| `GET /health` | Liveness | 200 |
| `GET /splittrax/trips` | Caller's trips as ledgers `{ trip, members, expenses, settlements }`, newest first | 200 |
| `POST /splittrax/trips` | Create a trip; caller becomes first member | 201, `Trip` |
| `GET /splittrax/trips/:tripId` | One ledger | 200 |
| `POST /splittrax/trips/:tripId/members` | Add a placeholder member by name | 201, `TripMember` |
| `DELETE /splittrax/trips/:tripId` | Delete a trip nobody recorded anything in (admin only) | 200, `data: null` |
| `POST /splittrax/trips/:tripId/cancel` | Cancel `{ reason? }` (admin only). Debts stay and can still be settled | 200, `Trip` |
| `POST /splittrax/trips/:tripId/reopen` | Undo a cancel (admin only) | 200, `Trip` |
| `DELETE /splittrax/trips/:tripId/members/:memberId` | Remove a member nothing refers to | 200, `data: null` |
| `POST /splittrax/trips/:tripId/members/:memberId/leave` | Mark a referenced member as left (hidden from new expenses, stays in history and balances) | 200, `TripMember` |
| `POST /splittrax/trips/:tripId/members/:memberId/rejoin` | Bring them back | 200, `TripMember` |
| `POST /splittrax/trips/:tripId/invites` | Invite link for a placeholder `{ memberId }` | 201, `TripInvite` |
| `GET /splittrax/invites/:code` | Public preview `{ invite, trip, member, memberCount }` | 200 |
| `POST /splittrax/invites/:code/claim` | Claim the spot, or `{ newMemberName }` to join as new | 200, `{ tripId }` |
| `PUT /splittrax/trips/:tripId/expenses/:id` | Upsert an expense with items and splits (client-chosen id) | 200, `Expense` |
| `DELETE /splittrax/trips/:tripId/expenses/:id` | Delete an expense (the Flutter app still has this route; prefer void) | 200, `data: null` |
| `POST /splittrax/trips/:tripId/expenses/:id/void` | Take it out of the balances `{ reason? }` (payer or admin) | 200, `Expense` |
| `POST /splittrax/trips/:tripId/expenses/:id/restore` | Put it back (payer or admin) | 200, `Expense` |
| `POST /splittrax/trips/:tripId/settlements` | Record a payment `{ id?, fromMemberId, toMemberId, amount }` (idempotent on `id`) | 201, `Settlement` |
| `POST /splittrax/trips/:tripId/settlements/:id/void` | Take a payment out of the balances `{ reason? }` (the member who paid, or the admin) | 200, `Settlement` |
| `POST /splittrax/trips/:tripId/settlements/:id/restore` | Put it back | 200, `Settlement` |
| `GET /splittrax/trips/:tripId/places` | Saved picks | 200 |
| `POST /splittrax/trips/:tripId/places` | Save a pick `{ id?, placeRef, name, category }` | 201, `SavedPlace` |
| `DELETE /splittrax/trips/:tripId/places/:id` | Remove a pick | 200, `data: null` |
| `GET /splittrax/activity?limit=&cursor=` | Feed across the caller's trips, newest first. Returns an array; page by passing the last item's `createdAt` as `cursor`. `limit` 1-100, default 50 | 200 |

### Error codes

| Status | `errorCode` | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Invalid body, query, or id |
| 400 | `CANNOT_REMOVE_SELF` | Removing your own member |
| 404 | `TRIP_NOT_FOUND` | Missing trip, or you are not in it |
| 403 | `FORBIDDEN_ACTION` | You are in the trip but may not do this (see Rules) |
| 404 | `MEMBER_NOT_FOUND`, `EXPENSE_NOT_FOUND`, `SETTLEMENT_NOT_FOUND`, `PLACE_NOT_FOUND`, `INVITE_NOT_FOUND` | Missing record |
| 409 | `MEMBER_HAS_EXPENSES` | Member paid, shares in, or settled something |
| 409 | `MEMBER_NOT_PLACEHOLDER` | Inviting someone who already has an account |
| 409 | `TRIP_CANCELED` | New expense, new member or rejoin in a canceled trip |
| 409 | `TRIP_NOT_EMPTY` | Deleting a trip that has expenses or payments (voided ones count) |
| 409 | `ALREADY_VOIDED`, `NOT_VOIDED` | Void or edit something already voided; restore something that is not |
| 409 | `INVITE_ALREADY_CLAIMED`, `ALREADY_MEMBER` | Claim conflicts |
| 409 | `PLACE_ALREADY_SAVED`, `EXPENSE_ID_CONFLICT`, `SETTLEMENT_ID_CONFLICT` | Duplicates |
| 410 | `INVITE_EXPIRED` | Invites last 7 days |
| 422 | `SPLIT_TOTAL_MISMATCH` | Splits do not add up to the total |
| 422 | `UNKNOWN_MEMBER`, `DUPLICATE_SPLIT_MEMBER`, `DUPLICATE_ITEM_ID` | Bad member or item references |
| 422 | `ITEMS_REQUIRED`, `ITEM_UNASSIGNED`, `INVALID_TAX_SERVICE` | By-item and tax rules |
| 422 | `SPLIT_NOT_PROPORTIONAL` | An equal or by-item share is not the exact amount rounded down or up |
| 422 | `MEMBER_LEFT` | A member who left was put in a new expense |
| 422 | `SAME_MEMBER`, `INVALID_COORDINATES`, `INVALID_DATES` | Settlement and trip rules |

### Rules

- **Admin**: the member who created the trip (`trip.createdByMemberId`). One per trip. The admin can also act for placeholder members, who can't act for themselves.
- **Status**: only *canceled* is stored (`canceledAt`, `canceledByMemberId`, `cancelReason`). Planned, active, ended and settled are derived by the client from dates and balances, so they can never go stale.
- **Void instead of delete**: a voided expense or payment keeps its row (`voidedAt`, `voidedByMemberId`, `voidReason`). Balances ignore it, the ledger still returns it, and the activity entry still links to it. A void or restore bumps `updatedAt` on expenses, which the client uses to show "balances changed since you settled".
- **Who may void or restore**: an expense, its payer or the admin; a payment, the member who paid or the admin. Anyone else in the trip gets `403 FORBIDDEN_ACTION`. A non-member gets `404 TRIP_NOT_FOUND`.
- **Canceled trip**: no new expenses, members or rejoins (`409 TRIP_CANCELED`). Editing, voiding, restoring and recording payments still work, so debts can be settled. Taking over an existing placeholder through an invite is allowed; joining as a brand-new member is not.
- **Delete**: only the admin, and only a trip with no expense and no payment ever recorded (voided ones count). Otherwise cancel it.
- **Leaving**: a member something refers to can't be removed (`MEMBER_HAS_EXPENSES`, voided records included), so they are marked as left instead. The admin can mark anyone but themselves; a member can mark themselves; the admin can never leave. A left member can't be the payer, a split member or an item assignee of a *new* expense (`MEMBER_LEFT`), but an existing expense may keep them. They still count in balances and settle-up.
- **Rounding**: shares are whole rupiah and always sum to the total. For equal and by-item splits each share must be the exact proportional amount rounded down or up (`SPLIT_NOT_PROPORTIONAL`). The server does not enforce the client's tie order (payer first, then member creation order), only that bound. Custom splits are checked for their sum only. See `src/common/money-allocator.ts`.

### Try it

```bash
B=localhost:3000/api/v1

# Everything for the default user
curl $B/splittrax/trips

# Preview, then claim the seeded invite as a new user
curl $B/splittrax/invites/FARHAN23
curl -X POST $B/splittrax/invites/FARHAN23/claim -H 'x-mock-user-id: user-farhan' \
  -H 'content-type: application/json' -d '{}'

# Add an expense (Rydwan paid, split between two)
curl -X PUT $B/splittrax/trips/00000000-0000-4000-8000-000000000001/expenses/$(uuidgen) \
  -H 'content-type: application/json' -d '{
    "title":"Taxi","totalAmount":90000,
    "paidByMemberId":"00000000-0000-4000-8000-000000000011",
    "date":"2026-12-04T10:00:00Z","splitMode":"equal",
    "splits":[{"memberId":"00000000-0000-4000-8000-000000000011","amount":45000},
              {"memberId":"00000000-0000-4000-8000-000000000012","amount":45000}]}'
```

## Tests

```bash
npm test          # 178 unit tests: every service, the money rounding rule, the seed data, validation helpers
npm run test:e2e  # 48 HTTP tests: envelope, validation, auth, every endpoint, a two-phone trip journey, and the negative cases (cancel, void, leave, delete)
npm run test:all
```

Unit tests wire services around a fresh store (`test/support/harness.ts`). E2E tests boot the real app with the same pipes, filter and interceptor as production (`test/support/app.ts`).

## What is not here

Persistence, real authentication, rate limiting, receipt image upload, and place search (the Flutter app calls Google Places directly; only the group's saved picks live here). This is deliberate for the first pass. See `CLAUDE.md` for how to move the module into `monetrax-nest-core`.

import { expect } from 'vitest';
import { ActivityService } from '../../src/activity/activity.service.js';
import { ApiError } from '../../src/common/api-error.js';
import { ExpensesService } from '../../src/expenses/expenses.service.js';
import { InvitesService } from '../../src/invites/invites.service.js';
import { ActivityLogger } from '../../src/mock/activity-logger.service.js';
import { MockStore } from '../../src/mock/mock-store.js';
import { TripAccessService } from '../../src/mock/trip-access.service.js';
import { PlacesService } from '../../src/places/places.service.js';
import { SettlementsService } from '../../src/settlements/settlements.service.js';
import { TripsService } from '../../src/trips/trips.service.js';

/** Services wired by hand around a fresh seeded store (no Nest container). */
export function createHarness() {
  const store = new MockStore();
  const access = new TripAccessService(store);
  const logger = new ActivityLogger(store);
  return {
    store,
    access,
    logger,
    trips: new TripsService(store, access, logger),
    invites: new InvitesService(store, access, logger),
    expenses: new ExpensesService(store, access, logger),
    settlements: new SettlementsService(store, access, logger),
    places: new PlacesService(store, access, logger),
    activity: new ActivityService(store, access),
  };
}

/** Asserts `fn` throws an `ApiError` with this status and error code. */
export function expectApiError(
  fn: () => unknown,
  status: number,
  errorCode: string,
): void {
  let thrown: unknown;
  try {
    fn();
  } catch (e) {
    thrown = e;
  }
  expect(thrown, 'expected an ApiError to be thrown').toBeInstanceOf(ApiError);
  const err = thrown as ApiError;
  expect(err.getStatus()).toBe(status);
  expect(err.errorCode).toBe(errorCode);
}

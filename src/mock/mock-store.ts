import { Injectable } from '@nestjs/common';
import type {
  ActivityRecord,
  ExpenseRecord,
  InviteRecord,
  MemberRecord,
  MockState,
  SavedPlaceRecord,
  SettlementRecord,
  TripRecord,
} from './models.js';
import { buildSeed } from './seed.js';

/**
 * The whole "database": plain arrays seeded on boot. State lives in process
 * memory and resets on restart. Swap for real persistence behind the same
 * services later; nothing outside `src/mock` touches these arrays directly
 * except the feature services.
 */
@Injectable()
export class MockStore implements MockState {
  trips: TripRecord[] = [];
  members: MemberRecord[] = [];
  expenses: ExpenseRecord[] = [];
  settlements: SettlementRecord[] = [];
  places: SavedPlaceRecord[] = [];
  invites: InviteRecord[] = [];
  activity: ActivityRecord[] = [];

  constructor() {
    this.reset();
  }

  /** Restores the seed dataset (used by tests and the dev reset route). */
  reset(now: Date = new Date()): void {
    Object.assign(this, buildSeed(now));
  }
}

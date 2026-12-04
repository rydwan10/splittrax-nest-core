import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { MockStore } from './mock-store.js';
import type { ActivityRecord, ActivityType } from './models.js';

export interface LogParams {
  tripId: string;
  type: ActivityType;
  actorMemberId: string;
  title: string;
  amount?: number | null;
  refId?: string | null;
}

/** Writes feed rows. Called by the feature services right after a change. */
@Injectable()
export class ActivityLogger {
  constructor(private readonly store: MockStore) {}

  log(params: LogParams): ActivityRecord {
    const record: ActivityRecord = {
      id: randomUUID(),
      tripId: params.tripId,
      type: params.type,
      actorMemberId: params.actorMemberId,
      title: params.title,
      amount: params.amount ?? null,
      refId: params.refId ?? null,
      createdAt: new Date().toISOString(),
    };
    this.store.activity.push(record);
    return record;
  }
}

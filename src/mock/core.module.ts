import { Global, Module } from '@nestjs/common';
import { ActivityLogger } from './activity-logger.service.js';
import { MockStore } from './mock-store.js';
import { TripAccessService } from './trip-access.service.js';

/** Global: every feature module needs the store and the shared helpers. */
@Global()
@Module({
  providers: [MockStore, TripAccessService, ActivityLogger],
  exports: [MockStore, TripAccessService, ActivityLogger],
})
export class CoreModule {}

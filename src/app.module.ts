import { Module } from '@nestjs/common';
import { ActivityModule } from './activity/activity.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { HealthController } from './health/health.controller.js';
import { InvitesModule } from './invites/invites.module.js';
import { CoreModule } from './mock/core.module.js';
import { PlacesModule } from './places/places.module.js';
import { SettlementsModule } from './settlements/settlements.module.js';
import { TripsModule } from './trips/trips.module.js';

@Module({
  imports: [
    CoreModule,
    TripsModule,
    InvitesModule,
    ExpensesModule,
    SettlementsModule,
    PlacesModule,
    ActivityModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

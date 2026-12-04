import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUserId } from '../common/current-user.decorator.js';
import { ActivityService } from './activity.service.js';
import { ActivityQueryDto } from './dto/activity-query.dto.js';

@Controller('splittrax/activity')
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  feed(@CurrentUserId() userId: string, @Query() query: ActivityQueryDto) {
    return this.activity.feed(userId, query);
  }
}

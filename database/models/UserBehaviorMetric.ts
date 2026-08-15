import { Model } from '@nozbe/watermelondb';
import { field, date } from '@nozbe/watermelondb/decorators';

export default class UserBehaviorMetric extends Model {
  static table = 'user_behavior_metrics';

  @field('user_id') userId: any;
  @field('activity_type') activityType: any;
  @field('discipline_name') disciplineName: any;
  @field('banca') banca: any;
  @field('response_time_seconds') responseTimeSeconds: any;
  @field('is_correct') isCorrect: any;
  @date('created_at') createdAt: any;
}
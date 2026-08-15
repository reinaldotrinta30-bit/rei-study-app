import { Model } from '@nozbe/watermelondb';
import { field, date } from '@nozbe/watermelondb/decorators';

export default class UserBehaviorMetric extends Model {
  static table = 'user_behavior_metrics';

  @field('user_id') userId!: string;
  @field('activity_type') activityType!: string;
  @field('discipline_name') disciplineName!: string;
  @field('banca') banca!: string;
  @field('response_time_seconds') responseTimeSeconds!: number;
  @field('is_correct') isCorrect!: boolean;
  @date('created_at') createdAt!: Date;
}
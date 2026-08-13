import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly, json } from '@nozbe/watermelondb/decorators';

const sanitizeJson = (rawJson: any) => rawJson || {};

export default class PlannerTask extends Model {
  static table = 'planner_tasks';

  @field('track_id') trackId: any;
  @field('discipline_id') disciplineId: any;
  @field('topic_id') topicId: any;
  @text('title') title: any;
  @text('task_type') taskType: any;
  @text('scheduled_date') scheduledDate: any;
  @text('scheduled_time') scheduledTime: any;
  @field('is_completed') isCompleted: any;
  @json('metadata', sanitizeJson) metadata: any;
  
  @readonly @date('created_at') createdAt: any;
}
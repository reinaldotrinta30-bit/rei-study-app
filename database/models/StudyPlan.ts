import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly, json } from '@nozbe/watermelondb/decorators';

const sanitizeJson = (rawJson: any) => rawJson || {};

export default class StudyPlan extends Model {
  static table = 'study_plans';

  @field('track_id') trackId: any;
  @text('start_date') startDate: any;
  @text('end_date') endDate: any;
  @field('is_active') isActive: any;
  @text('raw_structure') rawStructure: any;
  @json('weekly_plan', sanitizeJson) weeklyPlan: any;
  
  @readonly @date('created_at') createdAt: any;
}
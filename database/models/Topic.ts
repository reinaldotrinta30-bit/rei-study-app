import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly } from '@nozbe/watermelondb/decorators';

export default class Topic extends Model {
  static table = 'topics';

  @field('discipline_id') disciplineId: any;
  @field('parent_id') parentId: any;
  @text('name') name: any;
  
  @readonly @date('created_at') createdAt: any;
}
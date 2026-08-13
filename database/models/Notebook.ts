import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly } from '@nozbe/watermelondb/decorators';

export default class Notebook extends Model {
  static table = 'notebooks';

  @text('name') name: any;
  @field('parent_id') parentId: any;
  
  @readonly @date('created_at') createdAt: any;
}
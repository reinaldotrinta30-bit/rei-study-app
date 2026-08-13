import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly } from '@nozbe/watermelondb/decorators';

export default class Discipline extends Model {
  static table = 'disciplines';

  @text('name') name: any;
  @field('track_id') trackId: any;
  
  @readonly @date('created_at') createdAt: any;
}
import { Model } from '@nozbe/watermelondb';
import { text, date, readonly } from '@nozbe/watermelondb/decorators';

export default class Track extends Model {
  static table = 'tracks';

  @text('name') name: any;
  
  @readonly @date('created_at') createdAt: any;
}
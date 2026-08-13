import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export default class NotebookItem extends Model {
  static table = 'notebook_items';

  @field('notebook_id') notebookId: any;
  @field('item_id') itemId: any;
  
  @readonly @date('created_at') createdAt: any;
}
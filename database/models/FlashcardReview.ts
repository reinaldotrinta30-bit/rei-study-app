import { Model } from '@nozbe/watermelondb';
import { field, date } from '@nozbe/watermelondb/decorators';

export default class FlashcardReview extends Model {
  static table = 'flashcard_reviews';

  @field('item_id') itemId: any;
  @field('state') state: any;
  @field('difficulty') difficulty: any;
  @field('stability') stability: any;
  @field('reps') reps: any;
  @field('lapses') lapses: any;
  
  @date('last_review') lastReview: any;
  @date('next_review') nextReview: any;
}
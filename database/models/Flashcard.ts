import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly, json } from '@nozbe/watermelondb/decorators';

const sanitizeJson = (rawJson: any) => rawJson || {};

export default class Flashcard extends Model {
  static table = 'flashcards';

  @field('discipline_id') disciplineId: any;
  @field('topic_id') topicId: any;
  @text('front') front: any;
  @text('back') back: any;
  @json('metadata', sanitizeJson) metadata: any;
  
  @readonly @date('created_at') createdAt: any;
}
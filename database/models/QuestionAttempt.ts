import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export default class QuestionAttempt extends Model {
  static table = 'question_attempts';

  @field('question_id') questionId: any;
  @field('item_id') itemId: any;
  @field('notebook_id') notebookId: any;
  @field('is_correct') isCorrect: any;
  @field('time_spent_seconds') timeSpentSeconds: any;
  @field('time_spent_ms') timeSpentMs: any;
  
  @readonly @date('created_at') createdAt: any;
}
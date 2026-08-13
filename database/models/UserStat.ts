import { Model } from '@nozbe/watermelondb';
import { field, date } from '@nozbe/watermelondb/decorators';

export default class UserStat extends Model {
  static table = 'user_stats';

  @field('global_elo') globalElo: any;
  @field('total_questions_answered') totalQuestionsAnswered: any;
  @field('total_flashcards_reviewed') totalFlashcardsReviewed: any;
  
  @date('last_active') lastActive: any;
}
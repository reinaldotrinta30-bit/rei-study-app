import { Model } from '@nozbe/watermelondb';
import { field, text, date, readonly, json } from '@nozbe/watermelondb/decorators';

// Função para garantir que os campos JSONB do Supabase não quebrem
const sanitizeJson = (rawJson: any) => rawJson || {};

export default class Question extends Model {
  static table = 'questions';

  @text('external_id') externalId: any;
  @field('discipline_id') disciplineId: any;
  @field('topic_id') topicId: any;
  @field('track_id') trackId: any;
  @text('type') type: any;
  @text('status') status: any;
  @text('name') name: any;
  
  // A mágica: o WatermelonDB converte a string do SQLite de volta para Objeto React
  @json('content', sanitizeJson) content: any;
  @json('metadata', sanitizeJson) metadata: any;
  
  @field('elo_rating') eloRating: any;
  @field('is_attention') isAttention: any;
  
  @readonly @date('created_at') createdAt: any;
  @readonly @date('updated_at') updatedAt: any;
}
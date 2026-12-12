import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

export default class GamificationJourney extends Model {
  static table = 'gamification_journeys';

  @field('track_id') trackId?: string | null;
  @text('name') name?: string;
  @text('mode') mode?: string;
  @field('is_active') isActive?: boolean;
  @text('preset') preset?: string;
  @field('rules_json') rulesJson?: string;
  @field('structure_json') structureJson?: string;
  @field('created_at') createdAt?: number;
  @field('updated_at') updatedAt?: number;
}
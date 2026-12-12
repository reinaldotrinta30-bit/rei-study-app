import { Model } from '@nozbe/watermelondb';
import { field, text } from '@nozbe/watermelondb/decorators';

export default class GamificationProgress extends Model {
  static table = 'gamification_progress';

  @field('journey_id') journeyId?: string;
  @text('stage_key') stageKey?: string;
  @field('discipline_id') disciplineId?: string | null;
  @field('topic_id') topicId?: string | null;
  @field('level_index') levelIndex?: number;
  @text('status') status?: string;
  @field('stars') stars?: number;
  @field('runs_completed') runsCompleted?: number;
  @field('perfect_runs') perfectRuns?: number;
  @field('best_accuracy') bestAccuracy?: number;
  @field('checkpoint_json') checkpointJson?: string;
  @field('created_at') createdAt?: number;
  @field('updated_at') updatedAt?: number;
}
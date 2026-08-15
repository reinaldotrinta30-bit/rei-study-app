import { appSchema, tableSchema } from '@nozbe/watermelondb';

export const mySchema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'disciplines',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'track_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'flashcard_reviews',
      columns: [
        { name: 'item_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'state', type: 'number', isOptional: true },
        { name: 'difficulty', type: 'number', isOptional: true },
        { name: 'stability', type: 'number', isOptional: true },
        { name: 'reps', type: 'number', isOptional: true },
        { name: 'lapses', type: 'number', isOptional: true },
        { name: 'last_review', type: 'number', isOptional: true },
        { name: 'next_review', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'flashcards',
      columns: [
        { name: 'discipline_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'topic_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'front', type: 'string' },
        { name: 'back', type: 'string' },
        { name: 'metadata', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'user_behavior_metrics',
      columns: [
        { name: 'user_id', type: 'string', isOptional: true },
        { name: 'activity_type', type: 'string' },
        { name: 'discipline_name', type: 'string', isOptional: true },
        { name: 'banca', type: 'string', isOptional: true },
        { name: 'response_time_seconds', type: 'number' },
        { name: 'is_correct', type: 'boolean', isOptional: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'notebook_items',
      columns: [
        { name: 'notebook_id', type: 'string', isIndexed: true },
        { name: 'item_id', type: 'string', isIndexed: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'notebooks',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'parent_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'planner_tasks',
      columns: [
        { name: 'track_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'discipline_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'topic_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'title', type: 'string' },
        { name: 'task_type', type: 'string' },
        { name: 'scheduled_date', type: 'string' },
        { name: 'scheduled_time', type: 'string', isOptional: true }, 
        { name: 'is_completed', type: 'boolean', isOptional: true },
        { name: 'metadata', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'question_attempts',
      columns: [
        { name: 'question_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'item_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'notebook_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'is_correct', type: 'boolean' },
        { name: 'time_spent_seconds', type: 'number', isOptional: true },
        { name: 'time_spent_ms', type: 'number', isOptional: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'questions',
      columns: [
        { name: 'external_id', type: 'string', isOptional: true },
        { name: 'discipline_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'topic_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'track_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'type', type: 'string' },
        { name: 'status', type: 'string', isOptional: true },
        { name: 'name', type: 'string', isOptional: true },
        { name: 'content', type: 'string' },
        { name: 'metadata', type: 'string', isOptional: true },
        { name: 'elo_rating', type: 'number', isOptional: true },
        { name: 'is_attention', type: 'boolean', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'study_plans',
      columns: [
        { name: 'track_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'start_date', type: 'string' },
        { name: 'end_date', type: 'string' },
        { name: 'is_active', type: 'boolean', isOptional: true },
        { name: 'raw_structure', type: 'string', isOptional: true },
        { name: 'weekly_plan', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'topics',
      columns: [
        { name: 'discipline_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'parent_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'name', type: 'string' },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'tracks',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'user_stats',
      columns: [
        { name: 'global_elo', type: 'number', isOptional: true },
        { name: 'total_questions_answered', type: 'number', isOptional: true },
        { name: 'total_flashcards_reviewed', type: 'number', isOptional: true },
        { name: 'last_active', type: 'number', isOptional: true },
        { name: 'cognitive_profile', type: 'string', isOptional: true },
      ],
    }),
  ],
});
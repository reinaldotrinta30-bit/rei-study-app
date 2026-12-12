import { schemaMigrations, createTable } from '@nozbe/watermelondb/Schema/migrations';

export const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [
        createTable({
          name: 'gamification_journeys',
          columns: [
            { name: 'track_id', type: 'string', isOptional: true, isIndexed: true },
            { name: 'name', type: 'string' },
            { name: 'mode', type: 'string' },
            { name: 'is_active', type: 'boolean', isOptional: true },
            { name: 'preset', type: 'string', isOptional: true },
            { name: 'rules_json', type: 'string', isOptional: true },
            { name: 'structure_json', type: 'string', isOptional: true },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
        createTable({
          name: 'gamification_progress',
          columns: [
            { name: 'journey_id', type: 'string', isIndexed: true },
            { name: 'stage_key', type: 'string', isIndexed: true },
            { name: 'discipline_id', type: 'string', isOptional: true, isIndexed: true },
            { name: 'topic_id', type: 'string', isOptional: true, isIndexed: true },
            { name: 'level_index', type: 'number' },
            { name: 'status', type: 'string' },
            { name: 'stars', type: 'number', isOptional: true },
            { name: 'runs_completed', type: 'number', isOptional: true },
            { name: 'perfect_runs', type: 'number', isOptional: true },
            { name: 'best_accuracy', type: 'number', isOptional: true },
            { name: 'checkpoint_json', type: 'string', isOptional: true },
            { name: 'created_at', type: 'number' },
            { name: 'updated_at', type: 'number' },
          ],
        }),
      ],
    },
  ],
});
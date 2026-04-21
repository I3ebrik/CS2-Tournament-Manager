ALTER TABLE app_state
ADD COLUMN IF NOT EXISTS tournament_meta jsonb NOT NULL DEFAULT '{}'::jsonb;

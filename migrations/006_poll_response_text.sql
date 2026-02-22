-- 006: Add response_text to poll_votes for open-ended question responses
-- Allows users to type their own answer alongside or instead of selecting an option

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'poll_votes' AND column_name = 'response_text'
  ) THEN
    ALTER TABLE poll_votes ADD COLUMN response_text text;
  END IF;
END $$;

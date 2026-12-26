-- open: waiting for the over. scored: points are final. void: the over was never bowled.
ALTER TABLE predictions
    ADD COLUMN status    TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'scored', 'void')),
    ADD COLUMN over_runs INT;

-- Finds the predictions of one over quickly. It holds only open ones, so it stays small.
CREATE INDEX predictions_open_idx ON predictions (match_id, run, innings, over_no) WHERE status = 'open';

-- Finds the newest messages of one match without reading the whole table.
CREATE INDEX chat_messages_match_idx ON chat_messages (match_id, id);

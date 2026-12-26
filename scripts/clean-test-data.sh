#!/usr/bin/env bash
# Removes what the test scripts left in the live database: their accounts, predictions and chat messages.
# Run it on the server after every test on the live link.
#
#   bash scripts/clean-test-data.sh            only shows what would be deleted
#   bash scripts/clean-test-data.sh --delete   deletes it
#
# A test account is a fan whose email looks like <test>-<13 digits>-<number>@example.com, for example
# chat-1798309194118-7@example.com. Nobody can own an example.com address, and the admin is never a fan.
set -euo pipefail
cd "$(dirname "$0")/.."

last_step="ROLLBACK" # Without --delete, everything is undone at the end.
if [ "${1:-}" = "--delete" ]; then last_step="COMMIT"; fi

# One transaction, so it deletes everything or nothing.
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U krikbuzz -d krikbuzz --quiet --set ON_ERROR_STOP=1 <<END
BEGIN;
CREATE TEMP TABLE test_users ON COMMIT DROP AS
  SELECT id, split_part(email, '-', 1) AS test FROM users
  WHERE role = 'fan' AND email ~ '^(load|predict|chat|ask|check)-[0-9]{13}-[0-9]+@example[.]com$';

\echo Test data:
SELECT test, count(*) AS accounts,
       sum((SELECT count(*) FROM predictions p WHERE p.user_id = t.id)) AS predictions,
       sum((SELECT count(*) FROM chat_messages c WHERE c.user_id = t.id)) AS chat_messages
FROM test_users t GROUP BY test ORDER BY test;

DELETE FROM predictions WHERE user_id IN (SELECT id FROM test_users);
DELETE FROM chat_messages WHERE user_id IN (SELECT id FROM test_users);
DELETE FROM users WHERE id IN (SELECT id FROM test_users);

\echo What stays:
SELECT (SELECT count(*) FROM users WHERE role = 'admin') AS admins,
       (SELECT count(*) FROM users WHERE role = 'fan') AS fans,
       (SELECT count(*) FROM predictions) AS predictions,
       (SELECT count(*) FROM chat_messages) AS chat_messages;
$last_step;
END
if [ "$last_step" = "COMMIT" ]; then echo "Deleted."; else echo "Nothing was deleted. Use --delete to do it."; fi

package com.krikbuzz.prediction;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** All SQL for predictions and the leaderboard. */
@Repository
public class PredictionStore {

    private static final int TOP = 50;
    private static final int RECENT = 20;
    private static final String COLUMNS =
            "id, match_id, run, innings, over_no, bucket, status, points, over_runs, created_at";

    private final JdbcTemplate jdbc;

    public PredictionStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Throws DuplicateKeyException if this fan already has a prediction for the over. */
    Prediction insert(long userId, String matchId, int run, int innings, int over, String bucket) {
        // clock_timestamp() is the time right now, after any waiting for the lock on the match.
        return jdbc.queryForObject("""
                INSERT INTO predictions (user_id, match_id, run, innings, over_no, bucket, created_at)
                VALUES (?, ?, ?, ?, ?, ?, clock_timestamp())
                RETURNING\s""" + COLUMNS, this::readPrediction, userId, matchId, run, innings, over, bucket);
    }

    /** Gives points to all open predictions of one over. Returns how many there were. */
    int scoreOver(String matchId, int run, int innings, int over, int runs, String bucket) {
        // If the buckets differ and one of the two is the middle one, they are neighbours.
        return jdbc.update("""
                UPDATE predictions SET status = 'scored', over_runs = ?,
                    points = CASE WHEN bucket = ? THEN 10
                                  WHEN bucket = '6-10' OR ? = '6-10' THEN 3
                                  ELSE 0 END
                WHERE match_id = ? AND run = ? AND innings = ? AND over_no = ? AND status = 'open'
                """, runs, bucket, bucket, matchId, run, innings, over);
    }

    /** For an innings that ended early: the overs after this one will never be bowled. */
    int voidOversAfter(String matchId, int run, int innings, int over) {
        return jdbc.update("""
                UPDATE predictions SET status = 'void', points = 0
                WHERE match_id = ? AND run = ? AND innings = ? AND over_no > ? AND status = 'open'
                """, matchId, run, innings, over);
    }

    /** How many fans picked each bucket for one over. A fan has at most one pick for it, so every row is one fan. */
    Map<String, Integer> countPicks(String matchId, int run, int innings, int over) {
        Map<String, Integer> picks = new LinkedHashMap<>();
        PredictionRules.BUCKETS.forEach(bucket -> picks.put(bucket, 0));
        jdbc.query("""
                SELECT bucket, count(*) AS fans FROM predictions
                WHERE match_id = ? AND run = ? AND innings = ? AND over_no = ? GROUP BY bucket
                """, row -> {
            picks.put(row.getString("bucket"), row.getInt("fans"));
        }, matchId, run, innings, over);
        return picks;
    }

    MyPredictions findMine(long userId, String matchId) {
        List<Prediction> recent = jdbc.query("SELECT " + COLUMNS + """
                 FROM predictions WHERE user_id = ? AND match_id = ?
                ORDER BY run DESC, innings DESC, over_no DESC LIMIT ?
                """, this::readPrediction, userId, matchId, RECENT);
        return jdbc.queryForObject("""
                SELECT coalesce(sum(points), 0) AS points,
                       count(*) FILTER (WHERE points = 10) AS exact,
                       count(*) FILTER (WHERE status = 'scored') AS played
                FROM predictions WHERE user_id = ? AND match_id = ?
                """, (row, number) -> new MyPredictions(recent, row.getInt("points"), row.getInt("exact"),
                row.getInt("played")), userId, matchId);
    }

    /** userId may be null. If it is not, that fan's own row is returned too, whatever its rank. */
    public Leaderboard leaderboard(String matchId, Long userId) {
        List<LeaderboardRow> rows = jdbc.query("""
                WITH totals AS (
                    SELECT user_id,
                           sum(points) AS points,
                           count(*) FILTER (WHERE points = 10) AS exact,
                           count(*) FILTER (WHERE status = 'scored') AS played,
                           min(created_at) AS first_prediction
                    FROM predictions WHERE match_id = ? GROUP BY user_id
                ), ranked AS (
                    SELECT row_number() OVER (ORDER BY points DESC, exact DESC, first_prediction, user_id) AS rank,
                           user_id, points, exact, played
                    FROM totals WHERE played > 0
                )
                SELECT rank, user_id, name, points, exact, played
                FROM ranked JOIN users ON users.id = ranked.user_id
                WHERE rank <= ? OR user_id = ?
                ORDER BY rank
                """, this::readRow, matchId, TOP, userId);
        List<LeaderboardRow> top = rows.stream().filter(row -> row.rank() <= TOP).toList();
        LeaderboardRow me = rows.stream()
                .filter(row -> userId != null && row.userId() == userId).findFirst().orElse(null);
        return new Leaderboard(top, me);
    }

    private Prediction readPrediction(ResultSet row, int number) throws SQLException {
        // getInt would turn an empty value into 0.
        return new Prediction(row.getLong("id"), row.getString("match_id"), row.getInt("run"),
                row.getInt("innings"), row.getInt("over_no"), row.getString("bucket"), row.getString("status"),
                row.getObject("points", Integer.class), row.getObject("over_runs", Integer.class),
                row.getObject("created_at", OffsetDateTime.class).toInstant());
    }

    private LeaderboardRow readRow(ResultSet row, int number) throws SQLException {
        return new LeaderboardRow(row.getInt("rank"), row.getLong("user_id"), row.getString("name"),
                row.getInt("points"), row.getInt("exact"), row.getInt("played"));
    }
}

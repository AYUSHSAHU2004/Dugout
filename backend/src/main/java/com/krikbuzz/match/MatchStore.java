package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.web.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/** All SQL for matches and balls. */
@Repository
public class MatchStore {

    /** Every ball stays in the database, but a fan who was away gets at most this many of the newest ones. */
    public static final int REPLAY_SIZE = 3000;

    private static final String SELECT_MATCH = "SELECT id, title, team_a, team_b, last_seq, state FROM matches";

    private final JdbcTemplate jdbc;
    private final JsonMapper json;

    public MatchStore(JdbcTemplate jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** Does nothing if the match exists, so a restart never resets a match. */
    public void createIfMissing(String id, String title, String teamA, String teamB, MatchState state) {
        jdbc.update("""
                INSERT INTO matches (id, title, team_a, team_b, status, state) VALUES (?, ?, ?, ?, ?, ?::jsonb)
                ON CONFLICT (id) DO NOTHING
                """, id, title, teamA, teamB, status(state), json.writeValueAsString(state));
    }

    public List<MatchRow> findAll() {
        return jdbc.query(SELECT_MATCH + " ORDER BY id", this::readMatch);
    }

    public MatchRow find(String matchId) {
        return one(jdbc.query(SELECT_MATCH + " WHERE id = ?", this::readMatch, matchId));
    }

    /** Makes every other transaction that wants this row wait until ours has ended. */
    public MatchRow findAndLock(String matchId) {
        return one(jdbc.query(SELECT_MATCH + " WHERE id = ? FOR UPDATE", this::readMatch, matchId));
    }

    /**
     * Lets other predictions read the row at the same time, but advanceBall must wait until our transaction
     * has ended. If advanceBall came first, this waits for it and then returns the row it has written.
     */
    public MatchRow findAndShare(String matchId) {
        return one(jdbc.query(SELECT_MATCH + " WHERE id = ? FOR SHARE", this::readMatch, matchId));
    }

    public void updateMatch(String matchId, long lastSeq, MatchState state) {
        jdbc.update("""
                UPDATE matches SET last_seq = ?, run = ?, status = ?, state = ?::jsonb, version = version + 1
                WHERE id = ?
                """, lastSeq, state.run(), status(state), json.writeValueAsString(state), matchId);
    }

    /** Returns the ball with the time at which it was stored. */
    public Ball insertBall(Ball ball) {
        // clock_timestamp() is the time right now. now() would be when the transaction began, before the lock.
        OffsetDateTime createdAt = jdbc.queryForObject("""
                INSERT INTO balls (match_id, seq, run, innings, over_no, ball_in_over, legal, payload,
                                   commentary, commentary_source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, clock_timestamp())
                RETURNING created_at
                """, OffsetDateTime.class,
                ball.matchId(), ball.seq(), ball.run(), ball.innings(), ball.over(), ball.ballInOver(),
                // The line is only in its own column, because a live line may replace it later.
                ball.legal(), json.writeValueAsString(ball.withCommentary(null)),
                ball.commentary(), ball.commentary() == null ? null : "bank");
        return ball.withCommentaryAndTime(ball.commentary(), createdAt.toInstant());
    }

    /** Puts a live line in the place of the bank line. */
    public void saveLiveCommentary(String matchId, long seq, String line) {
        jdbc.update("UPDATE balls SET commentary = ?, commentary_source = 'live' WHERE match_id = ? AND seq = ?",
                line, matchId, seq);
    }

    /** Balls with since < seq <= latest, oldest first. */
    public List<Ball> findBalls(String matchId, long since, long latest) {
        return jdbc.query("""
                SELECT payload, commentary, created_at FROM balls
                WHERE match_id = ? AND seq > ? AND seq <= ? ORDER BY seq
                """, this::readBall, matchId, since, latest);
    }

    /** The balls of one run up to and including the seq latest, oldest first. */
    public List<Ball> findBallsOfRun(String matchId, int run, long latest) {
        return jdbc.query("""
                SELECT payload, commentary, created_at FROM balls
                WHERE match_id = ? AND run = ? AND seq <= ? ORDER BY seq
                """, this::readBall, matchId, run, latest);
    }

    /** null if there is no such run. */
    public Ball findLastBallOfRun(String matchId, int run) {
        List<Ball> balls = jdbc.query("""
                SELECT payload, commentary, created_at FROM balls
                WHERE match_id = ? AND run = ? ORDER BY seq DESC LIMIT 1
                """, this::readBall, matchId, run);
        return balls.isEmpty() ? null : balls.getFirst();
    }

    /** true if the last ball is at least this old, or if there is none. Only the database's clock is used. */
    public boolean isBallDue(String matchId, long intervalMs) {
        List<Boolean> due = jdbc.queryForList("""
                SELECT created_at <= clock_timestamp() - ? * interval '1 millisecond' FROM balls
                WHERE match_id = ? ORDER BY seq DESC LIMIT 1
                """, Boolean.class, intervalMs, matchId);
        return due.isEmpty() || due.getFirst();
    }

    /** 0 if the match has no balls yet. */
    public long oldestSeq(String matchId) {
        return jdbc.queryForObject("SELECT coalesce(min(seq), 0) FROM balls WHERE match_id = ?", Long.class, matchId);
    }

    private MatchRow one(List<MatchRow> rows) {
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "MATCH_NOT_FOUND", "There is no match with this id.");
        }
        return rows.getFirst();
    }

    private String status(MatchState state) {
        return state.phase().name().toLowerCase(Locale.ROOT);
    }

    private MatchRow readMatch(ResultSet row, int number) throws SQLException {
        return new MatchRow(row.getString("id"), row.getString("title"), row.getString("team_a"),
                row.getString("team_b"), row.getLong("last_seq"),
                json.readValue(row.getString("state"), MatchState.class));
    }

    private Ball readBall(ResultSet row, int number) throws SQLException {
        Instant ts = row.getObject("created_at", OffsetDateTime.class).toInstant();
        return json.readValue(row.getString("payload"), Ball.class)
                .withCommentaryAndTime(row.getString("commentary"), ts);
    }
}

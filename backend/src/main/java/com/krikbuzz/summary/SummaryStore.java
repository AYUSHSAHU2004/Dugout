package com.krikbuzz.summary;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class SummaryStore {

    private final JdbcTemplate jdbc;
    private final JsonMapper json;

    public SummaryStore(JdbcTemplate jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    boolean exists(String matchId, int run, int innings) {
        return jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM innings_summaries WHERE match_id = ? AND run = ? AND innings = ?)
                """, Boolean.class, matchId, run, innings);
    }

    /** false if this innings already has a summary. The primary key allows only one, also with two app instances. */
    boolean insert(InningsSummary summary) {
        return jdbc.update("""
                INSERT INTO innings_summaries (match_id, run, innings, content) VALUES (?, ?, ?, ?::jsonb)
                ON CONFLICT DO NOTHING
                """, summary.matchId(), summary.run(), summary.innings(), json.writeValueAsString(summary)) == 1;
    }

    /** The newest ones, oldest first. */
    List<InningsSummary> newest(String matchId, int count) {
        return jdbc.query("""
                SELECT content FROM innings_summaries WHERE match_id = ? ORDER BY run DESC, innings DESC LIMIT ?
                """, (row, number) -> json.readValue(row.getString("content"), InningsSummary.class), matchId, count)
                .reversed();
    }
}

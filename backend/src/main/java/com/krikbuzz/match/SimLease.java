package com.krikbuzz.match;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Makes sure that only one app instance runs the simulator of a match. */
@Component
public class SimLease {

    private final JdbcTemplate jdbc;
    // Different for every start of the app.
    private final String holder = UUID.randomUUID().toString();

    public SimLease(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Takes the lease if it is free or has expired, or extends it if it is already ours.
     * It is one statement, so two instances can never both succeed. Only the database's clock is used.
     */
    public boolean takeOrRenew(String matchId) {
        int rows = jdbc.update("""
                INSERT INTO sim_lease (match_id, holder, expires_at) VALUES (?, ?, now() + interval '5 seconds')
                ON CONFLICT (match_id)
                DO UPDATE SET holder = excluded.holder, expires_at = excluded.expires_at
                WHERE sim_lease.holder = excluded.holder OR sim_lease.expires_at < now()
                """, matchId, holder);
        return rows == 1;
    }

    /** Lets another instance take over at once, without waiting for the lease to expire. */
    public void release(String matchId) {
        jdbc.update("DELETE FROM sim_lease WHERE match_id = ? AND holder = ?", matchId, holder);
    }
}

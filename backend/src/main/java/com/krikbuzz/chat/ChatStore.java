package com.krikbuzz.chat;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** All SQL for the chat. */
@Repository
public class ChatStore {

    private static final int NEWEST = 50;

    private final JdbcTemplate jdbc;

    public ChatStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    ChatMessage insert(String matchId, long userId, String text) {
        return jdbc.queryForObject("""
                WITH saved AS (
                    INSERT INTO chat_messages (match_id, user_id, text) VALUES (?, ?, ?) RETURNING *
                )
                SELECT saved.*, users.name FROM saved JOIN users ON users.id = saved.user_id
                """, this::read, matchId, userId, text);
    }

    List<ChatMessage> newest(String matchId) {
        // The inner query finds the newest 50, and the outer one puts them back in the order of the talk.
        return jdbc.query("""
                SELECT newest.*, users.name
                FROM (SELECT * FROM chat_messages WHERE match_id = ? ORDER BY id DESC LIMIT ?) AS newest
                JOIN users ON users.id = newest.user_id
                ORDER BY newest.id
                """, this::read, matchId, NEWEST);
    }

    private ChatMessage read(ResultSet row, int number) throws SQLException {
        return new ChatMessage(row.getLong("id"), row.getString("match_id"), row.getLong("user_id"),
                row.getString("name"), row.getString("text"),
                row.getObject("created_at", OffsetDateTime.class).toInstant());
    }
}

package com.krikbuzz;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

class SchemaTest extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void flywayCreatesAllTables() {
        List<String> tables = jdbc.queryForList(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'", String.class);

        assertThat(tables).containsExactlyInAnyOrder(
                "users", "matches", "balls", "predictions", "chat_messages",
                "innings_summaries", "commentary_bank", "sim_lease", "flyway_schema_history");
    }

    @Test
    void emailIsUniqueIgnoringCase() {
        String insert = "INSERT INTO users (email, password_hash, name, role) VALUES (?, 'x', 'Test Fan', 'fan')";
        jdbc.update(insert, "Schema.Test@example.com");

        assertThatThrownBy(() -> jdbc.update(insert, "schema.test@EXAMPLE.com"))
                .isInstanceOf(DuplicateKeyException.class);
    }
}

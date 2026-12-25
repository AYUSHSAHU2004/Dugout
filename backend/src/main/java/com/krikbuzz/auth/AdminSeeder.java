package com.krikbuzz.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** Creates the admin account when the app starts. Nothing else can create an admin. */
@Component
public class AdminSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeeder.class);

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final String adminEmail;
    private final String adminPassword;

    public AdminSeeder(JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                       @Value("${ADMIN_EMAIL:}") String adminEmail,
                       @Value("${ADMIN_PASSWORD:}") String adminPassword) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.adminEmail = adminEmail;
        this.adminPassword = adminPassword;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (adminEmail.isBlank() || adminPassword.isBlank()) {
            log.warn("No admin account: ADMIN_EMAIL and ADMIN_PASSWORD are not both set.");
            return;
        }
        String email = AccountRules.cleanEmail(adminEmail);
        AccountRules.checkNewPassword(adminPassword);

        // If the account exists, the env vars win. That is also how to change the admin password.
        jdbc.update("""
                INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, 'Admin', 'admin')
                ON CONFLICT (lower(email))
                DO UPDATE SET password_hash = excluded.password_hash, role = 'admin'
                """, email, passwordEncoder.encode(adminPassword));
        log.info("Admin account is ready.");
    }
}

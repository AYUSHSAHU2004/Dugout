package com.krikbuzz.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Creates the admin accounts when the app starts: the real admin, and an optional second one for the evaluators.
 * Nothing else can create an admin.
 */
@Component
public class AdminSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeeder.class);

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final String adminEmail;
    private final String adminPassword;
    private final String evaluatorEmail;
    private final String evaluatorPassword;

    public AdminSeeder(JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                       @Value("${ADMIN_EMAIL:}") String adminEmail,
                       @Value("${ADMIN_PASSWORD:}") String adminPassword,
                       @Value("${EVALUATOR_ADMIN_EMAIL:}") String evaluatorEmail,
                       @Value("${EVALUATOR_ADMIN_PASSWORD:}") String evaluatorPassword) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.adminEmail = adminEmail;
        this.adminPassword = adminPassword;
        this.evaluatorEmail = evaluatorEmail;
        this.evaluatorPassword = evaluatorPassword;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (adminEmail.isBlank() || adminPassword.isBlank()) {
            log.warn("No admin account: ADMIN_EMAIL and ADMIN_PASSWORD are not both set.");
        } else {
            seed(adminEmail, adminPassword, "Admin");
            log.info("Admin account is ready.");
        }

        if (evaluatorEmail.isBlank() || evaluatorPassword.isBlank()) {
            log.info("No evaluator admin: EVALUATOR_ADMIN_EMAIL and EVALUATOR_ADMIN_PASSWORD are not both set.");
        } else if (evaluatorEmail.strip().equalsIgnoreCase(adminEmail.strip())) {
            // Otherwise the evaluator's password would replace the one of the real admin.
            log.error("No evaluator admin: EVALUATOR_ADMIN_EMAIL must not be the same as ADMIN_EMAIL.");
        } else {
            seed(evaluatorEmail, evaluatorPassword, "Evaluator");
            log.info("Evaluator admin account is ready.");
        }
    }

    private void seed(String email, String password, String name) {
        String cleanEmail = AccountRules.cleanEmail(email);
        AccountRules.checkNewPassword(password);

        // If the account exists, the env vars win. That is also how to change the password.
        // It is one statement, so two instances that start together still make only one account.
        jdbc.update("""
                INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'admin')
                ON CONFLICT (lower(email))
                DO UPDATE SET password_hash = excluded.password_hash, role = 'admin'
                """, cleanEmail, passwordEncoder.encode(password), name);
    }
}

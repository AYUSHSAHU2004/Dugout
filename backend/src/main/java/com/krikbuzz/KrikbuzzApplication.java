package com.krikbuzz;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;

// Excluded because it would create a default user with a random password. We have our own users table.
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class KrikbuzzApplication {

    public static void main(String[] args) {
        SpringApplication.run(KrikbuzzApplication.class, args);
    }
}

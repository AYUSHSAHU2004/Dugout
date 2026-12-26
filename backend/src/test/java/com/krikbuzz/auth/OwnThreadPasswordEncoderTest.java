package com.krikbuzz.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

class OwnThreadPasswordEncoderTest {

    @Test
    void hashesAndChecksPasswords() {
        PasswordEncoder encoder = new OwnThreadPasswordEncoder(new BCryptPasswordEncoder(4));

        String hash = encoder.encode("right password");

        assertThat(encoder.matches("right password", hash)).isTrue();
        assertThat(encoder.matches("wrong password", hash)).isFalse();
    }

    @Test
    void neverHashesOnTheVirtualThreadOfTheRequest() {
        List<Thread> hashedOn = new CopyOnWriteArrayList<>();
        PasswordEncoder encoder = new OwnThreadPasswordEncoder(new PasswordEncoder() {
            @Override
            public String encode(CharSequence password) {
                hashedOn.add(Thread.currentThread());
                return "hash";
            }

            @Override
            public boolean matches(CharSequence password, String hash) {
                hashedOn.add(Thread.currentThread());
                return true;
            }
        });

        // close() waits until all requests are done.
        try (ExecutorService requests = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 10; i++) {
                requests.submit(() -> encoder.encode("password"));
                requests.submit(() -> encoder.matches("password", "hash"));
            }
        }

        assertThat(hashedOn).hasSize(20);
        assertThat(hashedOn).noneMatch(Thread::isVirtual);
        assertThat(hashedOn).containsOnly(hashedOn.getFirst());
    }
}

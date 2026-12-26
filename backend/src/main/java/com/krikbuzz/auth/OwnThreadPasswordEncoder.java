package com.krikbuzz.auth;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Hashes passwords one at a time on a thread of its own.
 *
 * Hashing is slow on purpose. When 50 people sign up at once, 50 requests would hash at the same time
 * and share half a CPU with the match, and balls would come seconds late. This way the match competes
 * with one hash at most, and the other signups wait their turn.
 */
public class OwnThreadPasswordEncoder implements PasswordEncoder {

    private final PasswordEncoder encoder;
    private final ExecutorService thread = Executors.newSingleThreadExecutor(
            Thread.ofPlatform().daemon().name("password-hasher").factory());

    public OwnThreadPasswordEncoder(PasswordEncoder encoder) {
        this.encoder = encoder;
    }

    // join() makes only the calling request wait.
    @Override
    public String encode(CharSequence password) {
        return CompletableFuture.supplyAsync(() -> encoder.encode(password), thread).join();
    }

    @Override
    public boolean matches(CharSequence password, String hash) {
        return CompletableFuture.supplyAsync(() -> encoder.matches(password, hash), thread).join();
    }
}

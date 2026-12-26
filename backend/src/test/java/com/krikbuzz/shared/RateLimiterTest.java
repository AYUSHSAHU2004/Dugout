package com.krikbuzz.shared;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;

/** The Lua script, in a real Redis. */
class RateLimiterTest extends IntegrationTest {

    @Autowired
    RateLimiter limiter;

    @Autowired
    StringRedisTemplate redis;

    private final String key = "test:" + UUID.randomUUID();

    private long take(int max, Duration window) {
        // Without Redis nothing would be allowed after the first one, so the test would notice.
        return limiter.take(key, max, 1, window);
    }

    @Test
    void theWindowSlides() throws InterruptedException {
        Duration window = Duration.ofMillis(1500);
        assertThat(take(3, window)).isZero();
        Thread.sleep(900);
        assertThat(take(3, window)).isZero();
        assertThat(take(3, window)).isZero();
        long wait = take(3, window);
        assertThat(wait).isBetween(1L, 600L);

        // Only the first one has left the window. A counter that starts again every 1.5 s would allow 3 now.
        // The clock in Docker can run a little slower than ours, so ask until the limiter says yes.
        while (wait > 0) {
            Thread.sleep(wait);
            wait = take(3, window);
        }
        assertThat(take(3, window)).isPositive();
        assertThat(redis.getExpire("rate:" + key)).isLessThanOrEqualTo(2);
    }

    @Test
    void parallelRequestsShareTheLimit() throws Exception {
        Callable<Long> one = () -> take(5, Duration.ofSeconds(10));
        try (ExecutorService threads = Executors.newFixedThreadPool(40)) {
            List<Future<Long>> answers = threads.invokeAll(IntStream.range(0, 40).mapToObj(i -> one).toList());
            long allowed = 0;
            for (Future<Long> answer : answers) {
                allowed += answer.get() == 0 ? 1 : 0;
            }
            assertThat(allowed).isEqualTo(5);
        }
    }
}

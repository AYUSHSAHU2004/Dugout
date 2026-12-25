package com.krikbuzz.live;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Starts listening to Redis. If Redis is down when the app starts, tries again instead of stopping the app. */
@Component
public class BallListenerStarter {

    private static final Logger log = LoggerFactory.getLogger(BallListenerStarter.class);

    private final RedisMessageListenerContainer listener;

    public BallListenerStarter(RedisMessageListenerContainer listener) {
        this.listener = listener;
    }

    // Once started, the listener reconnects by itself after an outage.
    @Scheduled(fixedRate = 5000)
    void startIfNeeded() {
        if (listener.isRunning()) {
            return;
        }
        try {
            listener.start();
        } catch (RuntimeException e) {
            listener.stop();
            log.warn("Could not listen to Redis, will try again: {}", e.getMessage());
        }
    }
}

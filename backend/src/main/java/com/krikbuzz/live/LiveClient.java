package com.krikbuzz.live;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

/**
 * One connected fan. Its writer thread is the only code that sends on the socket, so a slow fan
 * makes only that thread wait. All other threads just leave a message or a signal and move on.
 */
class LiveClient {

    private static final Logger log = LoggerFactory.getLogger(LiveClient.class);
    private static final int MAX_WAITING_MESSAGES = 100;
    private static final long PING_EVERY = TimeUnit.SECONDS.toNanos(20);
    private static final long MAX_SILENCE = TimeUnit.SECONDS.toNanos(60);

    private final WebSocketSession session;
    private final MatchFeed feed;
    private final String hello;

    // Everything that is not a ball waits here. Balls are read from the feed.
    private final BlockingQueue<String> messages = new ArrayBlockingQueue<>(MAX_WAITING_MESSAGES);
    private final Semaphore signal = new Semaphore(0);
    private volatile boolean stopped;
    private volatile long lastHeard = System.nanoTime();

    // Only used by the writer thread.
    private long lastSentSeq;
    private long lastPing = System.nanoTime();

    LiveClient(WebSocketSession session, MatchFeed feed, String hello, long since) {
        this.session = session;
        this.feed = feed;
        this.hello = hello;
        this.lastSentSeq = since;
    }

    void start() {
        feed.join(this);
        Thread.ofVirtual().name("live-client-" + session.getId()).start(this::run);
    }

    void stop() {
        stopped = true;
        wakeUp();
    }

    void wakeUp() {
        signal.release();
    }

    void heard() {
        lastHeard = System.nanoTime();
    }

    /** Adds a message that is not a ball. If the queue is full, the oldest message is dropped. */
    void offer(String message) {
        while (!messages.offer(message)) {
            messages.poll();
        }
        wakeUp();
    }

    private void run() {
        try {
            send(hello);
            while (!stopped) {
                // Forget old signals first. One that comes from here on makes the loop run again.
                signal.drainPermits();
                sendNewBalls();
                checkConnection();
                // One message at a time, so that a new ball never waits behind more than one.
                String message = messages.poll();
                if (message != null) {
                    send(message);
                } else {
                    signal.tryAcquire(lastPing + PING_EVERY - System.nanoTime(), TimeUnit.NANOSECONDS);
                }
            }
        } catch (IOException | InterruptedException | RuntimeException e) {
            log.debug("Connection {} ended: {}", session.getId(), e.toString());
        } finally {
            // Every way to disconnect ends here.
            feed.leave(this);
            close();
        }
    }

    /** Replay and live are both this loop. It continues after the last ball sent, whatever that was. */
    private void sendNewBalls() throws IOException {
        for (Map.Entry<Long, String> ball : feed.ballsAfter(lastSentSeq).entrySet()) {
            long seq = ball.getKey();
            if (seq != lastSentSeq + 1) {
                // The balls in between are no longer in the ring.
                send("{\"type\":\"reset\",\"oldestSeq\":" + seq + "}");
            }
            send(ball.getValue());
            lastSentSeq = seq;
            checkConnection();
        }
    }

    private void checkConnection() throws IOException {
        long now = System.nanoTime();
        if (now - lastHeard > MAX_SILENCE) {
            throw new IOException("Nothing heard for 60 seconds");
        }
        if (now - lastPing >= PING_EVERY) {
            session.sendMessage(new PingMessage());
            lastPing = now;
        }
    }

    // Fails if the fan does not take the message within the send timeout set in LiveSocketHandler.
    private void send(String message) throws IOException {
        session.sendMessage(new TextMessage(message));
    }

    private void close() {
        try {
            session.close(CloseStatus.GOING_AWAY);
        } catch (IOException | RuntimeException e) {
            log.debug("Connection {} was already closed: {}", session.getId(), e.toString());
        }
    }
}

package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.krikbuzz.match.MatchStore;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

/** The real feed and client with a pretend network that the test can hold back. */
class LiveClientTest {

    private final MatchFeed feed = new MatchFeed("sandbox", 0, mock(MatchStore.class), new JsonMapper());
    private final WebSocketSession session = mock(WebSocketSession.class);
    private final CountDownLatch network = new CountDownLatch(1);
    private final BlockingQueue<String> sent = new LinkedBlockingQueue<>();

    @BeforeEach
    void connectPretendNetwork() throws Exception {
        doAnswer(call -> {
            network.await();
            sent.add(((TextMessage) call.getArgument(0)).getPayload());
            return null;
        }).when(session).sendMessage(any());
    }

    @Test
    void ballsGoFirstAndAFullQueueDropsTheOldestMessages() throws Exception {
        LiveClient client = new LiveClient(session, feed, "hello", 0);
        client.start();

        // Nobody may have to wait here, although nothing can be sent yet.
        for (int i = 1; i <= 150; i++) {
            feed.broadcast("message " + i);
        }
        feed.ingest(1, "ball 1");
        feed.ingest(2, "ball 2");
        network.countDown();

        List<String> expected = new ArrayList<>(List.of("hello", "ball 1", "ball 2"));
        IntStream.rangeClosed(51, 150).forEach(i -> expected.add("message " + i));
        assertThat(take(expected.size())).isEqualTo(expected);

        client.stop();
        verify(session, timeout(5000)).close(any());
        assertThat(feed.clientCount()).isZero();
    }

    @Test
    void expiredSinceGetsAResetAndThenEverythingInTheRing() throws Exception {
        network.countDown();
        // The ring holds 3000, so balls 1 to 10 have dropped out of it.
        for (int seq = 1; seq <= 3010; seq++) {
            feed.ingest(seq, "ball " + seq);
        }

        LiveClient client = new LiveClient(session, feed, "hello", 9);
        client.start();

        List<String> expected = new ArrayList<>(List.of("hello", "{\"type\":\"reset\",\"oldestSeq\":11}"));
        IntStream.rangeClosed(11, 3010).forEach(seq -> expected.add("ball " + seq));
        assertThat(take(expected.size())).isEqualTo(expected);

        // And it goes on live.
        feed.ingest(3011, "ball 3011");
        assertThat(take(1)).containsExactly("ball 3011");
        client.stop();
    }

    @Test
    void sinceJustBeforeTheOldestBallNeedsNoReset() throws Exception {
        network.countDown();
        for (int seq = 1; seq <= 3010; seq++) {
            feed.ingest(seq, "ball " + seq);
        }

        LiveClient client = new LiveClient(session, feed, "hello", 10);
        client.start();

        assertThat(take(2)).containsExactly("hello", "ball 11");
        client.stop();
    }

    private List<String> take(int count) throws InterruptedException {
        List<String> taken = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            taken.add(sent.poll(5, TimeUnit.SECONDS));
        }
        return taken;
    }
}

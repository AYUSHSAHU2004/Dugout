package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.match.MatchService;
import com.krikbuzz.match.MatchStore;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;

/** Two real app instances that share PostgreSQL and Redis, each with fans of its own. */
class TwoInstancesTest extends IntegrationTest {

    private static final String SANDBOX = "sandbox";

    @Autowired
    MatchService matchService;

    @Autowired
    MatchStore store;

    @Autowired
    MatchFeeds feeds;

    private ConfigurableApplicationContext other;
    private int otherPort;

    @BeforeEach
    void startTheOtherInstance() {
        other = startSecondInstance();
        otherPort = Integer.parseInt(other.getEnvironment().getProperty("local.server.port"));
    }

    @AfterEach
    void stopTheOtherInstance() {
        other.close(); // Does nothing if the test has stopped it already.
    }

    @Test
    void fansOnBothGetTheSameBallsInTheSameOrderWhoeverBowls() throws Exception {
        long before = store.find(SANDBOX).lastSeq();
        TestFan here = connect(port);
        TestFan there = connect(otherPort);

        MatchService otherService = other.getBean(MatchService.class);
        for (int i = 0; i < 20; i++) {
            (i % 3 == 0 ? otherService : matchService).advanceBall(SANDBOX);
        }

        List<JsonNode> ballsHere = here.ballsUpTo(before + 20);
        List<JsonNode> ballsThere = there.ballsUpTo(before + 20);
        assertThat(ballsHere).extracting(TestFan::seq)
                .containsExactlyElementsOf(LongStream.rangeClosed(before + 1, before + 20).boxed().toList());
        assertThat(ballsThere).isEqualTo(ballsHere);
        here.close();
        there.close();
    }

    @Test
    void chatAndANewCommentaryLineReachTheOtherInstance() throws Exception {
        TestFan there = connect(otherPort);
        String token = signup("two-" + UUID.randomUUID() + "@example.com").token();

        http.post().uri("/api/matches/sandbox/chat").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("text", "good evening")).exchange()
                .expectStatus().isCreated();
        assertThat(there.nextOfType("chat").get("text").asString()).isEqualTo("good evening");

        long seq = matchService.advanceBall(SANDBOX).seq();
        there.ballsUpTo(seq);
        store.saveLiveCommentary(SANDBOX, seq, "New line.");
        other.getBean(CommentaryPublisher.class).send(SANDBOX, seq, "New line.");
        assertThat(there.nextOfType("commentary").get("text").asString()).isEqualTo("New line.");
        there.close();

        // A fan who connects later gets the ball with the new line, on both instances.
        for (int instance : List.of(port, otherPort)) {
            TestFan late = TestFan.connect(instance, "?matchId=sandbox&since=" + (seq - 1));
            late.next();
            assertThat(late.next().get("commentary").asString()).isEqualTo("New line.");
            late.close();
        }
    }

    @Test
    void presenceIsTheTotalOfBoth() throws Exception {
        TestFan here = connect(port);
        TestFan there = connect(otherPort);
        TestFan thereToo = connect(otherPort);

        waitForPresence(here, 3);
        waitForPresence(there, 3);
        assertThat(feeds.find(SANDBOX).clientCount()).isEqualTo(1);

        // Our only fan leaves. Somebody is still watching, on the other instance.
        here.close();
        waitForPresence(there, 2);
        assertThat(feeds.find(SANDBOX).isWatched()).isTrue();

        there.close();
        thereToo.close();
        TestFan last = connect(port);
        waitForPresence(last, 1);
        last.close();
    }

    @Test
    void anInstanceThatStopsSendsItsFansAwayAtOnceAndTheyMissNothing() throws Exception {
        TestFan there = connect(otherPort);
        long seq = matchService.advanceBall(SANDBOX).seq();
        there.ballsUpTo(seq);

        Thread stopping = Thread.startVirtualThread(other::close);
        assertThat(there.closeCode.get(3, TimeUnit.SECONDS)).isEqualTo(1001);
        long missed = matchService.advanceBall(SANDBOX).seq();

        TestFan back = TestFan.connect(port, "?matchId=sandbox&since=" + seq);
        back.next();
        assertThat(back.ballsUpTo(missed)).extracting(TestFan::seq).containsExactly(missed);
        // Its fans are no longer counted, without waiting until Redis forgets it.
        waitForPresence(back, 1);
        back.close();
        stopping.join();
    }

    private TestFan connect(int instance) throws InterruptedException {
        TestFan fan = TestFan.connect(instance, "?matchId=sandbox");
        fan.nextOfType("hello");
        return fan;
    }

    /** The counts come every 5 seconds, and an old one may still be on its way. */
    private void waitForPresence(TestFan fan, int count) throws InterruptedException {
        for (int i = 0; i < 4; i++) {
            if (fan.nextOfType("presence").get("count").asInt() == count) {
                return;
            }
        }
        throw new AssertionError("The count was never " + count);
    }
}

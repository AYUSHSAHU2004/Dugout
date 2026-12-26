package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.llm.FakeLlmClient;
import com.krikbuzz.shared.RedisGuard;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;

class ChatBroadcastTest extends IntegrationTest {

    @Autowired
    FakeLlmClient llm;

    @Autowired
    RedisGuard guard;

    private String token;

    @BeforeEach
    void newFan() {
        llm.reset();
        token = signup("talker-" + UUID.randomUUID() + "@example.com").token();
    }

    private int send(String matchId, String text) {
        return http.post().uri("/api/matches/" + matchId + "/chat").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("text", text)).exchange()
                .returnResult(Void.class).getStatus().value();
    }

    @Test
    void aMessageReachesAllFansOfItsMatchAndNobodyElse() throws Exception {
        TestFan first = TestFan.connect(port, "?matchId=sandbox");
        TestFan second = TestFan.connect(port, "?matchId=sandbox");
        TestFan other = TestFan.connect(port, "?matchId=demo");
        first.nextOfType("hello");
        second.nextOfType("hello");
        other.nextOfType("hello");

        assertThat(send("sandbox", "<b>for sandbox</b>")).isEqualTo(201);
        assertThat(send("demo", "for demo")).isEqualTo(201);

        for (TestFan fan : new TestFan[] {first, second}) {
            JsonNode message = fan.nextOfType("chat");
            assertThat(message.propertyNames()).containsExactlyInAnyOrder(
                    "type", "id", "matchId", "userId", "name", "text", "createdAt");
            assertThat(message.get("matchId").asString()).isEqualTo("sandbox");
            assertThat(message.get("text").asString()).isEqualTo("<b>for sandbox</b>");
        }
        // It was sent later, but it is the first one that this fan gets.
        assertThat(other.nextOfType("chat").get("text").asString()).isEqualTo("for demo");
        first.close();
        second.close();
        other.close();
    }

    @Test
    void aBlockedMessageIsNotBroadcast() throws Exception {
        TestFan fan = TestFan.connect(port, "?matchId=sandbox");
        fan.nextOfType("hello");
        assertThat(send("sandbox", "fuck you")).isEqualTo(422);
        assertThat(send("sandbox", "good evening")).isEqualTo(201);
        assertThat(fan.nextOfType("chat").get("text").asString()).isEqualTo("good evening");
        fan.close();
    }

    /** The container is frozen, not stopped, so every command waits for its timeout. That is the worst case. */
    @Test
    void withoutRedisTheChatStillWorks() throws Exception {
        TestFan fan = TestFan.connect(port, "?matchId=sandbox");
        fan.nextOfType("hello");
        freezeRedis();
        try {
            long start = System.nanoTime();
            for (int i = 0; i < 5; i++) {
                assertThat(send("sandbox", "message " + i)).isEqualTo(201);
                assertThat(fan.nextOfType("chat").get("text").asString()).isEqualTo("message " + i);
            }
            assertThat(send("sandbox", "one too many")).isEqualTo(429);
            // One wait of 2 seconds for the first command. Without RedisGuard it would be more than 40.
            assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
        } finally {
            unfreezeRedis();
            // Redis must be in use again by itself, a few seconds later. The other tests need it too.
            while (!guard.run(() -> true, () -> false)) {
                Thread.sleep(200);
            }
        }
        fan.close();
    }
}

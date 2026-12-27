package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.util.List;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.client.RestTestClient;

class MatchApiTest extends IntegrationTest {

    @Autowired
    MatchStore store;

    @Test
    void matchesListsDemoAndSandbox() {
        http.get().uri("/api/matches").exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.matches.length()").isEqualTo(2)
                .jsonPath("$.matches[0].id").isEqualTo("demo")
                .jsonPath("$.matches[1].id").isEqualTo("sandbox")
                .jsonPath("$.matches[1].title").isNotEmpty()
                .jsonPath("$.matches[1].teams.length()").isEqualTo(2)
                .jsonPath("$.matches[1].status").isNotEmpty()
                .jsonPath("$.matches[1].score.runs").isNumber()
                .jsonPath("$.matches[1].lastSeq").isNumber()
                .jsonPath("$.matches[1].run").isNumber()
                .jsonPath("$.matches[1].innings").isNumber()
                .jsonPath("$.matches[1].currentOver").isNumber()
                .jsonPath("$.matches[1].nextPrediction.run").isNumber()
                .jsonPath("$.matches[1].nextPrediction.innings").isNumber()
                .jsonPath("$.matches[1].nextPrediction.over").isNumber();
    }

    @Test
    void matchReturnsTheScorecard() {
        simulate("{\"count\":1}").expectStatus().isOk();
        MatchDetails details = http.get().uri("/api/matches/sandbox").exchange()
                .expectStatus().isOk()
                .expectBody(MatchDetails.class).returnResult().getResponseBody();

        assertThat(details).isEqualTo(MatchDetails.of(store.find("sandbox")));
        InningsCard current = details.scorecard().getLast();
        assertThat(current.innings()).isEqualTo(details.match().innings());
        assertThat(current.runs()).isEqualTo(details.match().score().runs());
        assertThat(current.batting()).hasSizeGreaterThanOrEqualTo(2);
    }

    @Test
    void sinceReturnsExactlyTheLaterBallsInOrder() {
        simulate("{\"count\":12}").expectStatus().isOk();
        long latest = store.find("sandbox").lastSeq();

        BallsResponse later = balls("?since=" + (latest - 5));
        assertThat(later.balls()).extracting(Ball::seq)
                .containsExactlyElementsOf(LongStream.rangeClosed(latest - 4, latest).boxed().toList());
        assertThat(later.latestSeq()).isEqualTo(latest);
        // Other tests bowl in sandbox too, so there can be more balls than one replay holds.
        long oldest = Math.max(1, latest - 2999);
        assertThat(later.oldestSeq()).isEqualTo(oldest);

        BallsResponse all = balls("");
        assertThat(all.balls()).extracting(Ball::seq)
                .containsExactlyElementsOf(LongStream.rangeClosed(oldest, latest).boxed().toList());

        assertThat(balls("?since=" + latest).balls()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"-1", "abc", "1.5", "99999999999999999999"})
    void badSinceReturns400(String since) {
        http.get().uri("/api/matches/sandbox/balls?since=" + since).exchange()
                .expectStatus().isBadRequest()
                .expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");
    }

    @Test
    void unknownMatchReturns404Everywhere() {
        for (String path : List.of("/api/matches/nope", "/api/matches/nope/balls")) {
            http.get().uri(path).exchange()
                    .expectStatus().isNotFound()
                    .expectBody().jsonPath("$.error").isEqualTo("MATCH_NOT_FOUND");
        }
        http.post().uri("/api/matches/nope/simulate").header("Authorization", "Bearer " + loginAsAdmin().token())
                .exchange().expectStatus().isNotFound();
    }

    @Test
    void simulatedBallHasEveryFieldOfTheContract() {
        simulate(null).expectStatus().isOk()
                .expectBody()
                .jsonPath("$.balls.length()").isEqualTo(1)
                .jsonPath("$.balls[0].keys()").value(keys -> assertThat((Iterable<?>) keys).map(Object::toString)
                        .containsExactlyInAnyOrder("type", "matchId", "seq", "run", "innings", "over", "ballInOver",
                                "legal", "batter", "nonStriker", "bowler", "runsBat", "extras", "extraType", "runs",
                                "wicket", "shot", "zone", "score", "commentary", "ts"))
                .jsonPath("$.balls[0].score.keys()").value(keys -> assertThat((Iterable<?>) keys).map(Object::toString)
                        .containsExactlyInAnyOrder("battingTeam", "runs", "wickets", "overs", "runRate", "target"))
                .jsonPath("$.balls[0].type").isEqualTo("ball")
                .jsonPath("$.balls[0].matchId").isEqualTo("sandbox")
                .jsonPath("$.balls[0].ts").value(ts -> assertThat(ts.toString()).matches("\\d{4}-\\d\\d-\\d\\dT.*Z"));
    }

    @Test
    void simulateReturnsTheSameBallsAsTheBallsEndpoint() {
        List<Ball> created = simulate("{\"count\":36}").expectStatus().isOk()
                .expectBody(SimulateResponse.class).returnResult().getResponseBody().balls();

        assertThat(created).hasSize(36);
        assertThat(balls("?since=" + (created.getFirst().seq() - 1)).balls()).isEqualTo(created);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"count\":0}", "{\"count\":37}", "{\"count\":-5}", "{\"count\":\"many\"}"})
    void badCountReturns400AndCreatesNothing(String body) {
        long before = store.find("sandbox").lastSeq();

        simulate(body).expectStatus().isBadRequest().expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");

        assertThat(store.find("sandbox").lastSeq()).isEqualTo(before);
    }

    private BallsResponse balls(String query) {
        return http.get().uri("/api/matches/sandbox/balls" + query).exchange()
                .expectStatus().isOk()
                .expectBody(BallsResponse.class).returnResult().getResponseBody();
    }

    private RestTestClient.ResponseSpec simulate(String body) {
        var request = http.post().uri("/api/matches/sandbox/simulate")
                .header("Authorization", "Bearer " + loginAsAdmin().token());
        if (body == null) {
            return request.exchange();
        }
        return request.contentType(MediaType.APPLICATION_JSON).body(body).exchange();
    }
}

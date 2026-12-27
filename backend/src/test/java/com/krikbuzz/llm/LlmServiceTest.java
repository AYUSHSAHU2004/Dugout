package com.krikbuzz.llm;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.llm.LlmException.Reason;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.env.MockEnvironment;

class LlmServiceTest {

    private static final Duration TIMEOUT = Duration.ofMillis(600);

    private final FakeLlmClient client = new FakeLlmClient();
    private final AtomicLong now = new AtomicLong(1_000_000);
    private final LlmService llm = TestLlm.service(client, TestLlm.SETTINGS, now::get);

    private Optional<String> ask(LlmService service) {
        return service.ask(LlmUse.ASK, new LlmRequest("system", "secret question", 10, 0, false), TIMEOUT);
    }

    private int callsFor(LlmService service) {
        int before = client.requests.size();
        ask(service);
        return client.requests.size() - before;
    }

    @Test
    void returnsTheAnswer() {
        client.alwaysAnswer("hello");
        assertThat(ask(llm)).contains("hello");
    }

    @Test
    void withoutAKeyNothingIsCalled() {
        assertThat(ask(TestLlm.service(client, TestLlm.settings("", 100, 100)))).isEmpty();
        assertThat(client.requests).isEmpty();
    }

    @Test
    void withABudgetOf0NothingIsCalled() {
        assertThat(ask(TestLlm.service(client, TestLlm.settings("key", 0, 100)))).isEmpty();
        assertThat(ask(TestLlm.service(client, TestLlm.settings("key", 100, 0)))).isEmpty();
        assertThat(client.requests).isEmpty();
    }

    @Test
    void stopsAtOnceWhenTheBudgetIsUsedUp() {
        // Without Redis only half of the 8 per minute may be used.
        LlmService service = TestLlm.service(client, TestLlm.settings("key", 8, 1000));
        for (int i = 0; i < 20; i++) {
            ask(service);
        }
        assertThat(client.requests).hasSize(4);
    }

    @Test
    void theCallsOfAnHourAreSpreadOut() throws InterruptedException {
        // 3600 an hour is one a second, so the test does not have to wait for 4 minutes.
        LlmService service = TestLlm.service(client, new LlmSettings("http://llm.invalid", "key", "m", "", 100, 3600, 1000));
        assertThat(callsFor(service)).isEqualTo(1);
        assertThat(callsFor(service)).isZero();
        Thread.sleep(1050);
        assertThat(callsFor(service)).isEqualTo(1);
        assertThat(callsFor(service)).isZero();
    }

    @Test
    void everyUseHasItsOwnBudget() {
        LlmService service = TestLlm.service(client, TestLlm.settings("key", 2, 1000));
        for (LlmUse use : LlmUse.values()) {
            assertThat(service.ask(use, new LlmRequest("s", "u", 10, 0, false), TIMEOUT)).isPresent();
        }
    }

    @Test
    void aServerErrorIsTriedOnceMore() {
        AtomicInteger calls = new AtomicInteger();
        client.behave((request, timeout) -> {
            if (calls.incrementAndGet() == 1) {
                throw new LlmException(Reason.SERVER_ERROR);
            }
            return "second";
        });
        assertThat(ask(llm)).contains("second");

        client.alwaysFail(Reason.SERVER_ERROR);
        assertThat(callsFor(llm)).isEqualTo(2);
    }

    @Test
    void otherErrorsAreNotTriedAgain() {
        for (Reason reason : new Reason[] {Reason.TIMEOUT, Reason.NO_CONNECTION, Reason.REFUSED, Reason.BAD_REPLY}) {
            client.alwaysFail(reason);
            assertThat(callsFor(llm)).as(reason.name()).isEqualTo(1);
        }
    }

    @Test
    void thereIsNoSecondTryWithoutTimeForIt() {
        client.behave((request, timeout) -> {
            Thread.sleep(timeout.toMillis() - 100);
            throw new LlmException(Reason.SERVER_ERROR);
        });
        long start = System.nanoTime();
        assertThat(callsFor(llm)).isEqualTo(1);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(TIMEOUT);
    }

    @Test
    void after5FailuresItPausesFor60Seconds() {
        client.alwaysFail(Reason.TIMEOUT);
        for (int i = 0; i < 5; i++) {
            assertThat(callsFor(llm)).isEqualTo(1);
        }
        assertThat(callsFor(llm)).isZero();
        now.addAndGet(59_999);
        assertThat(callsFor(llm)).isZero();

        // One more try is allowed now. It fails too, so the next pause begins at once.
        now.addAndGet(1);
        assertThat(callsFor(llm)).isEqualTo(1);
        assertThat(callsFor(llm)).isZero();

        now.addAndGet(60_000);
        client.alwaysAnswer("back");
        assertThat(ask(llm)).contains("back");
        client.alwaysFail(Reason.TIMEOUT);
        assertThat(callsFor(llm)).isEqualTo(1);
        assertThat(callsFor(llm)).isEqualTo(1);
    }

    @Test
    void a429PausesOnlyThisUseForTheTimeTheProviderAsksFor() {
        client.alwaysFail(Reason.RATE_LIMITED); // The fake says 30 seconds.
        assertThat(callsFor(llm)).isEqualTo(1);
        client.alwaysAnswer("ok");
        now.addAndGet(29_999);
        assertThat(callsFor(llm)).isZero();
        assertThat(llm.ask(LlmUse.MODERATION, new LlmRequest("s", "u", 10, 0, false), TIMEOUT)).contains("ok");
        now.addAndGet(1);
        assertThat(ask(llm)).contains("ok");
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void theLogHasNeitherTheTextNorTheKey(CapturedOutput output) {
        client.alwaysAnswer("secret answer");
        ask(llm);
        client.alwaysFail(Reason.TIMEOUT);
        ask(llm);
        assertThat(output).contains("ok", "100 tokens in", "TIMEOUT").doesNotContain("secret", "test-key");
        assertThat(TestLlm.SETTINGS.toString()).doesNotContain("test-key");
    }

    @Test
    void settingsComeFromTheEnvVarsOfTheUse() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("LLM_ASK_BASE_URL", "https://llm.example/v1/")
                .withProperty("LLM_ASK_API_KEY", " key ")
                .withProperty("LLM_ASK_MODEL", "big")
                .withProperty("LLM_ASK_RPM", "3")
                .withProperty("LLM_ASK_RPD", "");
        assertThat(LlmSettings.read(env, LlmUse.ASK))
                .isEqualTo(new LlmSettings("https://llm.example/v1", "key", "big", "", 3, 0, 90));
        assertThat(LlmSettings.read(env, LlmUse.COMMENTARY).isComplete()).isFalse();
        // This also has to work on a server whose .env does not have the variable yet.
        assertThat(LlmSettings.read(env, LlmUse.COMMENTARY).rph()).isEqualTo(15);
        assertThat(LlmSettings.read(env, LlmUse.SUMMARY).rph()).isEqualTo(4);
        assertThat(LlmSettings.read(env, LlmUse.SUMMARY).rpd()).isEqualTo(30);
    }
}

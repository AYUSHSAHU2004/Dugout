package com.krikbuzz.llm;

import com.krikbuzz.llm.LlmException.Reason;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Answers what the test tells it to. No test ever talks to a real provider. */
public class FakeLlmClient implements LlmClient {

    public interface Behaviour {
        String answer(LlmRequest request, Duration timeout) throws LlmException, InterruptedException;
    }

    public static final String ALLOW = "{\"allow\":true,\"category\":\"ok\"}";
    public static final String BLOCK = "{\"allow\":false,\"category\":\"insult\"}";

    public final List<LlmRequest> requests = new CopyOnWriteArrayList<>();
    private volatile Behaviour behaviour = (request, timeout) -> ALLOW;

    public void behave(Behaviour newBehaviour) {
        behaviour = newBehaviour;
    }

    public void alwaysAnswer(String text) {
        behave((request, timeout) -> text);
    }

    public void alwaysFail(Reason reason) {
        behave((request, timeout) -> {
            throw new LlmException(reason, Duration.ofSeconds(30));
        });
    }

    /** Uses up the whole timeout, like a provider that never answers. */
    public void hang() {
        behave((request, timeout) -> {
            Thread.sleep(timeout);
            throw new LlmException(Reason.TIMEOUT);
        });
    }

    public void reset() {
        requests.clear();
        alwaysAnswer(ALLOW);
    }

    @Override
    public LlmReply send(LlmSettings settings, LlmRequest request, Duration timeout) throws LlmException {
        requests.add(request);
        try {
            return new LlmReply(behaviour.answer(request, timeout), 100, 10);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }
}

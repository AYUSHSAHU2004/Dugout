package com.krikbuzz.summary;

import com.krikbuzz.llm.LlmRequest;
import com.krikbuzz.llm.LlmService;
import com.krikbuzz.llm.LlmUse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Turns the highlights into sentences: by the AI if it may and can, otherwise with our templates. */
@Component
public class SummaryWriter {

    private static final Logger log = LoggerFactory.getLogger(SummaryWriter.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(5);
    // Enough for three sentences and the few hidden thoughts of the model.
    private static final int MAX_TOKENS = 800;
    private static final double TEMPERATURE = 0.7;

    private static final String INSTRUCTIONS = """
            You write the highlights after an innings of a cricket match. The user turn is JSON with 3 highlights. \
            Each has a kind, a plain sentence, and the facts of that sentence.

            Rewrite each plain sentence as one lively, natural sentence for cricket fans, 60 to 150 characters.
            - Copy every fact of the highlight exactly as it is written, letter by letter, and use each one once. \
            For "45 runs" and "30 balls", never write "45 off 30" or "45-run".
            - Add no other number, also not as a word such as "one", "first", "fifty" or "double".
            - Add no other name: no other player, no team, no place. Never shorten a name.
            - Everything is about this one innings. Never write "match", "game" or "total".
            - Add no other information: not who won, not how somebody was out, no fours or sixes, no records.
            - No "he", "she", "his" or "her". No emoji, no quotes.
            - Do not begin all three in the same way.
            Reply with only this JSON, with the kind of each highlight as the key: \
            {"<kind>":"<sentence>","<kind>":"<sentence>","<kind>":"<sentence>"}""";

    private final LlmService llm;
    private final JsonMapper json;

    public SummaryWriter(LlmService llm, JsonMapper json) {
        this.llm = llm;
        this.json = json;
    }

    /** One line for each highlight, in the same order. Every sentence is checked alone, so some can be by the AI. */
    List<HighlightLine> write(List<Highlight> highlights, List<String> players, boolean mayUseAi) {
        JsonNode answer = mayUseAi ? askAi(highlights) : json.createObjectNode();
        List<HighlightLine> lines = new ArrayList<>();
        for (Highlight highlight : highlights) {
            String sentence = answer.path(highlight.kind()).asString("").strip();
            String problem = sentence.isEmpty() ? "no sentence" : SentenceCheck.problem(sentence, highlight, players);
            if (problem == null) {
                lines.add(new HighlightLine(highlight.kind(), sentence, "ai"));
            } else {
                if (mayUseAi) {
                    log.info("Innings summary: template for {} ({})", highlight.kind(), problem);
                }
                lines.add(new HighlightLine(highlight.kind(), highlight.sentence(), "template"));
            }
        }
        return lines;
    }

    /** An empty object if there is no usable answer. */
    private JsonNode askAi(List<Highlight> highlights) {
        List<Map<String, Object>> data = highlights.stream().map(highlight -> Map.<String, Object>of(
                "kind", highlight.kind(), "plain", highlight.sentence(), "facts", highlight.facts())).toList();
        String user = json.writeValueAsString(Map.of("highlights", data));
        String answer = llm.ask(LlmUse.SUMMARY,
                new LlmRequest(INSTRUCTIONS, user, MAX_TOKENS, TEMPERATURE, true), TIMEOUT).orElse("{}");
        try {
            return json.readTree(answer);
        } catch (JacksonException e) {
            return json.createObjectNode();
        }
    }
}

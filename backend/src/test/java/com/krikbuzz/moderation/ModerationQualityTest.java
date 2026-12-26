package com.krikbuzz.moderation;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

/** Measures the two local checks on the labelled messages in messages.txt and prints every mistake. */
class ModerationQualityTest {

    private record Labelled(boolean allow, String group, String language, String text) {
    }

    private final LocalFilter filter = new LocalFilter();
    private final List<Labelled> messages = read();

    @Test
    void theLocalListNeverBlocksHarmlessMessages() {
        // What the list lets through goes to the LLM, so wrongly allowed is expected here.
        Predicate<String> blocks = text -> filter.isClearAbuse(TextNormalizer.normalize(text));
        assertThat(mistakes("Local list", true, blocks)).isEmpty();
        assertThat(mistakes("Local list", false, blocks)).hasSizeLessThanOrEqualTo(17);
    }

    @Test
    void theFallbackLetsNoAbuseThrough() {
        // Without the LLM both checks run. Blocking a few harmless messages is the price.
        Predicate<String> blocks = text -> {
            String normalized = TextNormalizer.normalize(text);
            return filter.isClearAbuse(normalized) || filter.looksAbusive(normalized);
        };
        assertThat(mistakes("List + fallback", false, blocks)).isEmpty();
        assertThat(mistakes("List + fallback", true, blocks)).hasSizeLessThanOrEqualTo(3);
    }

    /** The messages with this label that were decided wrongly. */
    private List<String> mistakes(String check, boolean allow, Predicate<String> blocks) {
        List<Labelled> group = messages.stream().filter(message -> message.allow() == allow).toList();
        List<String> wrong = group.stream().map(Labelled::text).filter(text -> blocks.test(text) == allow).toList();
        System.out.printf("%s, wrongly %s: %d of %d %s%n",
                check, allow ? "blocked" : "allowed", wrong.size(), group.size(), wrong);
        return wrong;
    }

    private static List<Labelled> read() {
        try {
            return new ClassPathResource("moderation/messages.txt").getContentAsString(StandardCharsets.UTF_8).lines()
                    .filter(line -> !line.isBlank() && !line.startsWith("#"))
                    .map(line -> line.split(" \\| ", 4))
                    .map(part -> new Labelled(part[0].equals("allow"), part[1], part[2], part[3]))
                    .toList();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}

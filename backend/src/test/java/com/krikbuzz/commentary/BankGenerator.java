package com.krikbuzz.commentary;

import com.krikbuzz.llm.HttpLlmClient;
import com.krikbuzz.llm.LlmException;
import com.krikbuzz.llm.LlmReply;
import com.krikbuzz.llm.LlmRequest;
import com.krikbuzz.llm.LlmSettings;
import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Fills the commentary bank with lines written by an AI. Not a test and not part of the app: it is started by
 * hand, see README.md. The address and key are LLM_ASK_* from .env. The model and its reasoning effort are the
 * two arguments.
 *
 * The file is saved after every call and only situations with fewer than 4 lines are asked for. So it can be
 * stopped at any time, and the next start goes on from there.
 */
public final class BankGenerator {

    private static final Path BANK = Path.of("src/main/resources", CommentaryBank.FILE);
    private static final int LINES_PER_SITUATION = 4;
    private static final int SITUATIONS_PER_CALL = 15;
    private static final int MAX_CALLS = 25;
    private static final Duration TIMEOUT = Duration.ofSeconds(60);
    // Groq's free plan allows 8000 tokens and 10 calls a minute.
    private static final int TOKENS_PER_MINUTE = 7000;
    private static final int MAX_TOKENS = 2500;

    private static final String INSTRUCTIONS = """
            You are an experienced, lively TV cricket commentator. You write template lines that are read out \
            right after a ball. The user turn is a JSON list of situations. For each one, write as many lines as \
            "lines" says. They must sound like a real person speaking, and each must differ in structure and mood.

            Talk about the players, as a person in the commentary box would. Short, warm, spoken English. \
            Examples of the style. Write your own, never copy these:
            - Four, drive: "Cracking shot! {batter} leans into the drive and beats the man at {zone} for four."
            - Four, sweep: "{batter} gets down low, sweeps it past {zone}, and nobody is stopping that. Four!"
            - Six, pull: "Oh, that is massive! {batter} swivels and pulls {bowler} way over {zone} for six."
            - No run, defence: "Good ball, good answer. {batter} defends it calmly towards {zone}."
            - No run, play and miss: "Ooh, so close! {bowler} beats {batter} all ends up there."
            - Run, nudge: "{batter} nudges it towards {zone} and strolls through for an easy run."
            - Run twice, push: "Soft hands from {batter}, a push past {zone}, and they hurry back for more."
            - Caught, edge: "Edged, and taken! {fielder} holds on at {zone}, and {batter} has to go."
            - Bowled: "Right through the gate! {bowler} knocks back the stumps, and {batter} cannot believe it."
            - Run out: "Yes, no, oh dear! {fielder} swoops at {zone}, and {batter} is run out by a mile."
            - Wide: "{bowler} loses the line completely, and the umpire calls it wide."
            - Leg byes: "{batter} misses the flick, but it runs away off the pads. Leg byes will do nicely."

            Every line must be true for every ball of its situation. Rules:
            - 45 to 115 characters. One full sentence, or two short ones. Correct, natural grammar. Start with a \
            capital letter or a placeholder, and end with a full stop or an exclamation mark.
            - {batter}, {bowler}, {zone} and {fielder} are placeholders. They are filled in later, so write them \
            exactly like this. Every line has {batter}, {bowler} or {fielder} in it.
            - {zone} only where "zone" is true. It becomes a field position such as "long-on" or "square leg". A \
            preposition such as "to", "towards", "through", "past", "over" or "at" comes right before it, never "the", \
            and no noun directly after it. Never write the name of a field position yourself.
            - {fielder} only where "fielder" is true.
            - No digits and no number words, also not "one", "single", "couple", "pair", "first", "second", "twice". \
            Only "four" when it went for four, and "six" when it went for six.
            - Name no other shot than the listed one, and say nothing that "what" does not tell you: no score, no \
            over, no other balls, no pitch or kind of delivery such as yorker, spin or short ball, no free hit.
            - No "he", "she", "his", "her". No names, no quotes, no emoji. No capitals inside a sentence.

            Bad lines, because nobody speaks like this:
            - "A powerful pull rockets the ball to {zone}, and {fielder} leaps to snatch the catch."
            - "Steer shot rolls to {zone}, prompting a fast run."
            - "Byes as {batter} misses and the batters run."
            Do not make the shot or the ball the subject of most lines. Never write "rockets", "prompting", "sends \
            the ball", "delivery" or "securing". Start the lines of one situation in different ways.

            Reply with only this JSON: {"s0":["line","line"],"s1":["line","line"]}""";


    private static final String AFTER_ZONE = "(and|as|but|for|with|in|to|while|where|before|after|off|from|by|on|is|can"
            + "|brings|perfectly)";

    private static final JsonMapper JSON = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT).build();

    private BankGenerator() {
    }

    public static void main(String[] args) throws IOException, InterruptedException {
        LlmSettings settings = readSettings(args[0], args[1]);
        HttpLlmClient client = new HttpLlmClient(JSON);
        Map<Situation, Set<String>> situations = AllSituations.withZones();
        Map<String, List<String>> bank = load();
        Map<String, Integer> refused = new TreeMap<>();
        int accepted = 0;
        System.out.println(situations.size() + " situations, model " + settings.model());

        for (int call = 1; call <= MAX_CALLS; call++) {
            List<Situation> open = new ArrayList<>(situations.keySet());
            open.removeIf(s -> linesOf(bank, s).size() >= LINES_PER_SITUATION);
            if (open.isEmpty()) {
                break;
            }
            // Mixed, because 15 similar situations in one call get 15 similar answers.
            Collections.shuffle(open);
            open = open.subList(0, Math.min(open.size(), SITUATIONS_PER_CALL));
            String answer = ask(client, settings, open, situations, bank);
            for (int i = 0; i < open.size(); i++) {
                Situation situation = open.get(i);
                List<String> lines = bank.computeIfAbsent(situation.key(), key -> new ArrayList<>());
                for (String line : linesInAnswer(answer, "s" + i)) {
                    String problem = bankProblem(situation, line, bank);
                    if (problem != null) {
                        refused.merge(problem, 1, Integer::sum);
                        System.out.println("  refused (" + problem + ") " + situation.key() + ": " + line);
                    } else if (lines.size() < LINES_PER_SITUATION) {
                        lines.add(line);
                        accepted++;
                    }
                }
            }
            JSON.writeValue(BANK.toFile(), bank);
            System.out.println("Call " + call + ": " + accepted + " accepted so far, "
                    + refused.values().stream().mapToInt(Integer::intValue).sum() + " refused");
        }
        long missing = situations.keySet().stream()
                .filter(s -> linesOf(bank, s).size() < LINES_PER_SITUATION).count();
        System.out.println("Accepted " + accepted + ", refused " + refused);
        System.out.println(missing + " situations still have fewer than " + LINES_PER_SITUATION + " lines");
    }

    /** The rules of LineRules, and some that only matter for a line with placeholders. */
    static String bankProblem(Situation situation, String line, Map<String, List<String>> bank) {
        String problem = LineRules.problem(situation, line);
        if (problem != null) {
            return problem;
        }
        // "the {batter}", "{zone} region", and a sentence that starts with a zone in lower case.
        if (line.matches(".*\\b(?i:the|a|an) \\{.*")
                || line.matches(".*\\{zone}(?! " + AFTER_ZONE + "\\b)[ '’-].*")
                || line.matches("(.*[.!?] )?\\{zone}.*")) {
            return "grammar around a placeholder";
        }
        if (!line.contains("{batter}") && !line.contains("{bowler}") && !line.contains("{fielder}")) {
            return "no player";
        }
        if (line.matches("(?i).*\\b(rockets|prompting|sends the ball|delivery|securing)\\b.*")) {
            return "nobody speaks like this";
        }
        if (!line.matches("(\\p{Lu}|\\{).*[.!]")) {
            return "not a full sentence";
        }
        if (situation.is("caught") && line.matches("(?i).*\\b(roll|land|skid|bounce|run)(s|ed|ing)?\\b.*")) {
            return "caught: the ball touched the ground";
        }
        if (INSTRUCTIONS.contains(line)) {
            return "copied from the examples";
        }
        // The batter who is run out may be the one who did not hit the ball.
        if (situation.is("run_out") && !situation.shot().isEmpty()
                && line.matches("(?i).*\\{batter}('s|’s)? (\\w+ )?" + shotStem(situation) + ".*")) {
            return "run out: says who hit the ball";
        }
        return bank.values().stream().anyMatch(lines -> lines.contains(line)) ? "duplicate" : null;
    }

    private static String shotStem(Situation situation) {
        return situation.shot().substring(0, Math.min(4, situation.shot().length()));
    }

    /**
     * Reads the list of one situation. The answer is not read as one JSON text, because a single wrong comma
     * would then throw all 60 lines away.
     */
    private static List<String> linesInAnswer(String answer, String id) {
        List<String> lines = new ArrayList<>();
        Matcher list = Pattern.compile("\"" + id + "\"\\s*:\\s*\\[([^\\]]*)]").matcher(answer);
        if (list.find()) {
            Matcher line = Pattern.compile("\"([^\"]+)\"").matcher(list.group(1));
            while (line.find()) {
                // Some models write a special hyphen that looks the same.
                lines.add(line.group(1).strip().replace('\u2011', '-'));
            }
        }
        return lines;
    }

    private static String ask(HttpLlmClient client, LlmSettings settings, List<Situation> open,
                                Map<Situation, Set<String>> situations, Map<String, List<String>> bank)
            throws InterruptedException {
        List<Map<String, Object>> wanted = new ArrayList<>();
        for (int i = 0; i < open.size(); i++) {
            Situation s = open.get(i);
            Map<String, Object> one = new LinkedHashMap<>();
            one.put("id", "s" + i);
            one.put("what", describe(s));
            one.put("shot", s.shot());
            // Told only that there is one. If the model sees "point", it writes "point" instead of {zone}.
            one.put("zone", situations.get(s).stream().anyMatch(LineRules::isFieldPosition));
            one.put("fielder", s.is("caught") || s.is("stumped") || s.is("run_out"));
            one.put("lines", LINES_PER_SITUATION - linesOf(bank, s).size());
            one.put("taken", linesOf(bank, s));
            wanted.add(one);
        }
        LlmRequest request = new LlmRequest(INSTRUCTIONS, JsonMapper.shared().writeValueAsString(wanted),
                MAX_TOKENS, 0, false);
        try {
            LlmReply reply = client.send(settings, request, TIMEOUT);
            System.out.println("  " + reply.tokensIn() + " tokens in, " + reply.tokensOut() + " out");
            // Wait until the limit has recovered from this call. Groq counts MAX_TOKENS, not what was really used.
            Thread.sleep(Duration.ofSeconds(3 + 60L * (reply.tokensIn() + MAX_TOKENS) / TOKENS_PER_MINUTE));
            return reply.text();
        } catch (LlmException e) {
            System.out.println("  Call failed: " + e.getReason());
            // After a 429, wait as long as the provider asks for.
            Thread.sleep(e.getRetryAfter().plusSeconds(6));
        }
        return "";
    }

    private static String describe(Situation s) {
        String shot = "the " + s.shot();
        return switch (s.outcome()) {
            case "runs" -> switch (s.runs()) {
                case 0 -> s.shot().equals("play and miss")
                        ? "No run. {bowler} beats the bat, {batter} misses it completely, and the keeper takes it."
                        : "No run. The batter plays " + shot + " and the ball goes to a fielder.";
                case 1 -> "An easy or quick run after " + shot + ". Never write \"single\".";
                case 2 -> "The batters run and come back for more after " + shot + ". Do not say how many runs.";
                case 3 -> "The batters keep running hard while the ball is chased, after " + shot
                        + ". Do not say how many runs.";
                case 4 -> "The ball reaches the boundary along the ground after " + shot + ". Always say \"four\".";
                default -> "The ball flies over the rope after " + shot + ". Always say \"six\".";
            };
            case "wide" -> switch (s.runs()) {
                case 1 -> "A wide. The batter leaves it and the keeper takes it.";
                case 2 -> "A wide that gets past the keeper, and the batters also run.";
                default -> "A wide that gets past the keeper and runs away to the boundary.";
            };
            case "noball" -> switch (s.runs()) {
                case 0 -> s.shot().equals("play and miss")
                        ? "A no-ball by {bowler}, and {batter} misses it. Always say \"no-ball\"."
                        : "A no-ball by {bowler}. The batter plays " + shot + " to a fielder, so they stay "
                                + "where they are. Always say \"no-ball\".";
                case 1 -> "A no-ball, and the batters also get a run after " + shot + ". Always say \"no-ball\".";
                case 4 -> "A no-ball that the batter also hits to the boundary with " + shot
                        + ". Always say \"no-ball\" and \"four\".";
                default -> "A no-ball that the batter also hits over the rope with " + shot
                        + ". Always say \"no-ball\" and \"six\".";
            };
            case "bye" -> "Byes: {batter} misses, the ball gets past the keeper"
                    + (s.runs() == 4 ? " and reaches the boundary for four." : " and the batters run.");
            case "legbye" -> "Leg byes: {batter} misses the flick, the ball comes off the pads"
                    + (s.runs() == 4 ? " and reaches the boundary for four." : " and the batters run.");
            case "caught" -> "OUT, caught in the air at {zone} by {fielder}. Say that {batter} plays " + shot + ".";
            case "bowled" -> "OUT, bowled by {bowler}. {batter} misses the drive and the ball hits the stumps.";
            case "lbw" -> "OUT, lbw to {bowler}. {batter} misses the flick and is hit on the pads.";
            case "stumped" -> "OUT, stumped. {batter} misses the drive outside the crease and {fielder}, the keeper, "
                    + "takes off the bails.";
            case "hit_wicket" -> "OUT, hit wicket. {batter} tries to pull and touches the stumps.";
            default -> "OUT. Always say \"run out\". The ball goes to {zone} off " + shot
                    + ", there is a mix-up or a tight run, and {fielder} runs out {batter}. {batter} may be either of the two batters, so never say that "
                    + "{batter} hit the ball.";
        };
    }

    private static List<String> linesOf(Map<String, List<String>> bank, Situation situation) {
        return bank.getOrDefault(situation.key(), List.of());
    }

    private static Map<String, List<String>> load() {
        if (!Files.exists(BANK)) {
            return new TreeMap<>();
        }
        return JSON.readValue(BANK.toFile(), new TypeReference<TreeMap<String, List<String>>>() { });
    }

    private static LlmSettings readSettings(String model, String reasoningEffort) throws IOException {
        Properties env = new Properties();
        try (Reader file = Files.newBufferedReader(Path.of("../.env"))) {
            env.load(file);
        }
        return new LlmSettings(env.getProperty("LLM_ASK_BASE_URL"), env.getProperty("LLM_ASK_API_KEY"),
                model, reasoningEffort, 0, 0, 0);
    }
}

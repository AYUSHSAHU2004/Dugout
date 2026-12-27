package com.krikbuzz.ask;

import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Understands the usual questions without an LLM. It answers only if it knows EVERY word of the question and
 * the words together are in its table. So a name, a "not" or a comparison always goes on to the LLM.
 */
@Component
class KeywordRouter {

    /** What a word means. Words with the same meaning, in English or Hinglish, share one. For Devanagari see Hindi. */
    private enum Key {
        NOTHING, WHO, HOW_MANY, MOST, LAST, SCORE, RUNS, RATE, REQUIRED, TARGET, WICKETS, FALL, OUT,
        BATTER, BOWLER, SIXES, FOURS, EXTRAS, OVER, BALLS, PARTNERSHIP, WIN, TO_WIN
    }

    private static final Pattern INNINGS_NUMBER = Pattern.compile(
            "\\b(?:(1st|first|pehli)|2nd|second|dusri|doosri) innings?\\b|\\binnings? (?:(1)|2)\\b");
    private static final Pattern OVER_NUMBER = Pattern.compile("\\bover (\\d{1,2})\\b|\\b(\\d{1,2})(?:st|nd|rd|th) over\\b");
    // This tab always shows the last 6 balls, so another number is not for this router.
    private static final Pattern LAST_SIX_BALLS = Pattern.compile("\\b(last|pichli|pichle|aakhri|akhri) (?:6|six) (balls?|gend)\\b");
    // Alone, "match" and "last" mean something else than together.
    private static final Pattern OTHER_MATCH = Pattern.compile("\\b(last|previous|pichla|pichle|akhri|aakhri) (match|game)\\b");
    // "and" must stay unknown, but "aur kitne run chahiye" means "how many MORE runs are needed".
    private static final Pattern MORE_NEEDED = Pattern.compile("\\baur (?=(?:kitne )?(?:runs? )?chahiye\\b)");

    private static final Map<String, Key> WORDS = new HashMap<>();
    private static final Map<Set<Key>, Intent> INTENTS = new HashMap<>();

    static {
        // Words that change nothing. "not", "less", "after", "and" or "will" must never be in here.
        words(Key.NOTHING, "what whats which is are was were the a an of in on at this current currently now live so far "
                + "match game has have had been got get hit taken took take scored made fallen happened total please "
                + "tell show me how "
                + "hai hain h tha the thi ka ki ke ko kya mein me mai ab abhi tak ne is iss batao bata do bhai "
                + "banaye banae banaya bane bana lage maare mare maara lagaye liye liya hua hui hue raha rahe rahi kar ho gaye gaya gayi chal mujhe konsa kaunsa");
        words(Key.WHO, "who kaun kon kisne kiska kis");
        words(Key.HOW_MANY, "howmany kitne kitna kitni");
        words(Key.MOST, "most top best highest maximum max leading sabse zyada jyada");
        words(Key.LAST, "last previous pichla pichli pichle akhri aakhri");
        words(Key.SCORE, "score scorecard skor");
        words(Key.RUNS, "run runs");
        words(Key.RATE, "rate");
        words(Key.REQUIRED, "required needed need chahiye");
        words(Key.TARGET, "target");
        words(Key.WICKETS, "wicket wickets");
        words(Key.FALL, "fall fell gire gira giri");
        words(Key.OUT, "out");
        words(Key.BATTER, "batter batters batsman batsmen batting scorer crease");
        words(Key.BOWLER, "bowler bowlers bowling taker");
        words(Key.SIXES, "six sixes 6s chhakka chhakke chakka chakke");
        words(Key.FOURS, "four fours 4s chauka chauke");
        words(Key.EXTRAS, "extra extras");
        words(Key.OVER, "over overs");
        words(Key.BALLS, "ball balls gend");
        words(Key.PARTNERSHIP, "partnership saajhedari sajhedari");
        words(Key.WIN, "won winner result jeeta jeeti jita");
        // Not the same as WIN: "kaun jeet raha hai" asks who is ahead, and there is no answer to that.
        words(Key.TO_WIN, "jeetne jeet");

        fact(Intent.SCORE, Key.SCORE);
        fact(Intent.SCORE, Key.RUNS);
        fact(Intent.SCORE, Key.WICKETS);
        fact(Intent.SCORE, Key.HOW_MANY, Key.SCORE);
        fact(Intent.SCORE, Key.HOW_MANY, Key.RUNS);
        fact(Intent.SCORE, Key.HOW_MANY, Key.WICKETS);
        fact(Intent.SCORE, Key.HOW_MANY, Key.WICKETS, Key.FALL);
        fact(Intent.SCORE, Key.HOW_MANY, Key.OUT);
        fact(Intent.SCORE, Key.HOW_MANY, Key.OVER);
        person(Intent.TOP_SCORER, Key.MOST, Key.RUNS);
        person(Intent.TOP_SCORER, Key.MOST, Key.BATTER);
        person(Intent.TOP_SCORER, Key.MOST, Key.RUNS, Key.BATTER);
        person(Intent.TOP_WICKET_TAKER, Key.MOST, Key.WICKETS);
        person(Intent.TOP_WICKET_TAKER, Key.MOST, Key.BOWLER);
        person(Intent.TOP_WICKET_TAKER, Key.MOST, Key.WICKETS, Key.BOWLER);
        person(Intent.MOST_SIXES, Key.MOST, Key.SIXES);
        fact(Intent.MOST_SIXES, Key.HOW_MANY, Key.SIXES);
        person(Intent.MOST_FOURS, Key.MOST, Key.FOURS);
        fact(Intent.MOST_FOURS, Key.HOW_MANY, Key.FOURS);
        fact(Intent.RUN_RATE, Key.RUNS, Key.RATE);
        fact(Intent.RUN_RATE, Key.HOW_MANY, Key.RUNS, Key.RATE);
        fact(Intent.REQUIRED_RATE, Key.REQUIRED, Key.RUNS);
        fact(Intent.REQUIRED_RATE, Key.REQUIRED, Key.RATE);
        fact(Intent.REQUIRED_RATE, Key.REQUIRED, Key.RUNS, Key.RATE);
        fact(Intent.REQUIRED_RATE, Key.HOW_MANY, Key.REQUIRED, Key.RUNS);
        fact(Intent.REQUIRED_RATE, Key.TO_WIN, Key.REQUIRED, Key.RUNS);
        fact(Intent.REQUIRED_RATE, Key.TO_WIN, Key.HOW_MANY, Key.REQUIRED, Key.RUNS);
        fact(Intent.TARGET, Key.TARGET);
        fact(Intent.TARGET, Key.HOW_MANY, Key.TARGET);
        fact(Intent.OVER_RUNS, Key.OVER);
        fact(Intent.OVER_RUNS, Key.OVER, Key.RUNS);
        fact(Intent.OVER_RUNS, Key.HOW_MANY, Key.OVER, Key.RUNS);
        fact(Intent.OVER_RUNS, Key.LAST, Key.OVER);
        fact(Intent.OVER_RUNS, Key.LAST, Key.OVER, Key.RUNS);
        fact(Intent.OVER_RUNS, Key.HOW_MANY, Key.LAST, Key.OVER, Key.RUNS);
        fact(Intent.BEST_OVER, Key.MOST, Key.OVER);
        fact(Intent.BEST_OVER, Key.MOST, Key.OVER, Key.RUNS);
        fact(Intent.LAST_BALLS, Key.LAST, Key.BALLS);
        person(Intent.LAST_WICKET, Key.LAST, Key.WICKETS);
        person(Intent.LAST_WICKET, Key.LAST, Key.WICKETS, Key.FALL);
        person(Intent.LAST_WICKET, Key.LAST, Key.OUT);
        fact(Intent.FALL_OF_WICKETS, Key.FALL, Key.WICKETS);
        fact(Intent.EXTRAS, Key.EXTRAS);
        fact(Intent.EXTRAS, Key.EXTRAS, Key.RUNS);
        fact(Intent.EXTRAS, Key.HOW_MANY, Key.EXTRAS);
        fact(Intent.EXTRAS, Key.HOW_MANY, Key.EXTRAS, Key.RUNS);
        fact(Intent.PARTNERSHIP, Key.PARTNERSHIP);
        fact(Intent.PARTNERSHIP, Key.HOW_MANY, Key.PARTNERSHIP);
        fact(Intent.PARTNERSHIP, Key.HOW_MANY, Key.RUNS, Key.PARTNERSHIP);
        person(Intent.CURRENT_PLAYERS, Key.BATTER);
        person(Intent.CURRENT_PLAYERS, Key.BOWLER);
        person(Intent.MATCH_RESULT, Key.WIN);
    }

    private static void words(Key key, String list) {
        for (String word : list.split(" ")) {
            WORDS.put(word, key);
        }
    }

    private static void fact(Intent intent, Key... keys) {
        INTENTS.put(Set.of(keys), intent);
    }

    /** For answers that name a player or a team, so the question may also begin with "who". */
    private static void person(Intent intent, Key... keys) {
        fact(intent, keys);
        Set<Key> withWho = EnumSet.of(Key.WHO, keys);
        INTENTS.put(withWho, intent);
    }

    /** Empty means: not sure, ask the LLM. */
    Optional<Query> route(List<String> words) {
        String text = String.join(" ", Hindi.toHinglish(words));
        if (OTHER_MATCH.matcher(text).find()) {
            return Optional.empty();
        }
        text = text.replaceAll("\\bhow (many|much)\\b", "howmany");
        text = MORE_NEEDED.matcher(text).replaceAll("");
        text = LAST_SIX_BALLS.matcher(text).replaceAll("$1 $2");

        Integer over = null;
        Matcher overNumber = OVER_NUMBER.matcher(text);
        if (overNumber.find()) {
            over = Integer.valueOf(overNumber.group(1) != null ? overNumber.group(1) : overNumber.group(2));
            text = overNumber.replaceFirst("over");
        }
        Integer innings = null;
        Matcher inningsNumber = INNINGS_NUMBER.matcher(text);
        if (inningsNumber.find()) {
            innings = inningsNumber.group(1) != null || inningsNumber.group(2) != null ? 1 : 2;
            text = inningsNumber.replaceFirst("");
        }

        Set<Key> keys = EnumSet.noneOf(Key.class);
        for (String word : text.strip().split(" +")) {
            Key key = WORDS.get(word);
            if (key == null) {
                return Optional.empty();
            }
            keys.add(key);
        }
        keys.remove(Key.NOTHING);

        Intent intent = INTENTS.get(keys);
        // "Score" together with an over number can mean the runs in it or the score after it.
        if (intent == null || (over != null && intent != Intent.OVER_RUNS)) {
            return Optional.empty();
        }
        Query query = new Query(intent, null, null, innings, over);
        return query.fits() ? Optional.of(query) : Optional.empty();
    }
}

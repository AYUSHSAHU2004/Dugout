package com.krikbuzz.ask;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Rewrites Hindi words in Devanagari as the Hinglish words that KeywordRouter knows: "रन रेट क्या है" becomes
 * "run rate kya hai". So there is only one table of questions. A word that is not in here stays as it is, and
 * then the router gives up, as with every word it does not know.
 */
final class Hindi {

    // "which over" is written in several ways. Alone, "से" means "than", and that word must stay unknown.
    private static final Pattern WHICH = Pattern.compile("(?<![^ ])(?:कौन (?:सा|से|सी)|किस(?= ओवर))(?![^ ])");
    // "The batter who made the most runs", in Hindi "the runs-making batter".
    private static final Pattern THE_ONE_WHO = Pattern.compile("(?<![^ ])(?:बनाने|लेने|मारने|लगाने) (?:वाला|वाले|वाली)(?![^ ])");
    // "पांचवें" is "पांच" (5) with an ending, and speech recognition also writes "5वें".
    private static final Pattern ORDINAL = Pattern.compile("(.+)(?:वां|वें|वीं|वा|वे|वी)");

    private static final Map<String, String> WORDS = new HashMap<>();
    private static final Map<String, String> NUMBERS = new HashMap<>();

    static {
        // As in KeywordRouter: "नहीं", "कम", "बाद", "से" or a future form such as "जीतेगा" must never be in here.
        words("kya", "क्या");
        words("hai", "है हैं");
        words("tha", "था थे थी");
        words("ka", "का के की को");
        words("me", "में");
        words("on", "पर");
        words("ab", "अब अभी");
        words("tak", "तक");
        words("ne", "ने");
        words("is", "इस");
        words("batao", "बताओ बताइए बताइये बता");
        words("do", "दो");
        words("bhai", "भाई");
        words("mujhe", "मुझे");
        words("please", "प्लीज कृपया");
        words("total", "कुल टोटल");
        words("bane", "बने बना बनी बनाए बनाये बनाया");
        words("lage", "लगे लगा लगाए लगाये लगाया");
        words("maare", "मारे मारा");
        words("liye", "लिए लिये लिया");
        words("hua", "हुआ हुए हुये हुई");
        words("raha", "रहा रहे रही");
        words("kar", "कर");
        words("ho", "हो");
        words("gaye", "गए गये गया");
        words("chal", "चल");
        words("match", "मैच");
        words("game", "गेम");
        words("kaunsa", "कौनसा कौनसे कौनसी");
        words("kaun", "कौन");
        words("kisne", "किसने");
        words("kiska", "किसका किसकी किसके");
        words("kis", "किस");
        words("kitne", "कितने कितना कितनी");
        words("sabse", "सबसे");
        words("zyada", "ज्यादा अधिक सर्वाधिक");
        words("top", "टॉप");
        words("best", "बेस्ट सर्वश्रेष्ठ अच्छा अच्छे अच्छी");
        words("aakhri", "आखिरी अंतिम लास्ट");
        words("pichla", "पिछला");
        words("pichle", "पिछले");
        words("pichli", "पिछली");
        words("score", "स्कोर");
        words("scorecard", "स्कोरकार्ड");
        words("run", "रन रनों");
        words("rate", "रेट");
        words("run rate", "रनरेट");
        words("chahiye", "चाहिए चाहिये");
        words("required", "आवश्यक जरूरी जरूरत");
        words("jeetne", "जीतने जीत");
        words("aur", "और");
        words("target", "लक्ष्य टारगेट");
        words("wicket", "विकेट विकेटों");
        words("gire", "गिरे गिरा गिर");
        words("fall", "फॉल");
        words("of", "ऑफ");
        words("out", "आउट");
        words("batter", "बल्लेबाज बैट्समैन बैटर");
        words("batting", "बल्लेबाजी बैटिंग");
        words("scorer", "स्कोरर");
        words("crease", "क्रीज");
        words("bowler", "गेंदबाज बॉलर बोलर");
        words("bowling", "गेंदबाजी बॉलिंग बोलिंग");
        words("chhakke", "छक्का छक्के सिक्स");
        words("chauke", "चौका चौके");
        words("extras", "अतिरिक्त एक्स्ट्रा");
        words("over", "ओवर ओवरों");
        words("gend", "गेंद गेंदें गेंदों बॉल");
        words("partnership", "साझेदारी पार्टनरशिप");
        words("jeeta", "जीता जीती जीते");
        words("result", "विजेता नतीजा परिणाम रिजल्ट");
        words("innings", "पारी इनिंग इनिंग्स");

        words("1st", "पहला पहले पहली");
        words("2nd", "दूसरा दूसरे दूसरी");
        words("3rd", "तीसरा तीसरे तीसरी");
        words("4th", "चौथा चौथे चौथी");
        words("6th", "छठा छठे छठी");
        words("9th", "नवां नवें");
        String[] oneToTwenty = ("एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह "
                + "उन्नीस बीस").split(" ");
        for (int i = 0; i < oneToTwenty.length; i++) {
            NUMBERS.put(oneToTwenty[i], String.valueOf(i + 1));
        }
        NUMBERS.put("छः", "6");
        NUMBERS.put("छ", "6"); // Names.wordsOf drops the colon if somebody types "छ:".
    }

    private Hindi() {
    }

    private static void words(String hinglish, String list) {
        for (String word : list.split(" ")) {
            WORDS.put(word, hinglish);
        }
    }

    static List<String> toHinglish(List<String> words) {
        String text = simpleSpelling(String.join(" ", words));
        text = WHICH.matcher(text).replaceAll("कौनसा");
        text = THE_ONE_WHO.matcher(text).replaceAll("बनाए");
        List<String> result = new ArrayList<>();
        for (String word : text.split(" ")) {
            // "दो" is "give" in "बता दो" and "two" in "ओवर दो".
            boolean afterOver = !result.isEmpty() && result.getLast().equals("over");
            result.add(afterOver && word.equals("दो") ? "2" : translate(word));
        }
        return result;
    }

    private static String translate(String word) {
        if (WORDS.containsKey(word)) {
            return WORDS.get(word);
        }
        Matcher ordinal = ORDINAL.matcher(word);
        if (ordinal.matches()) {
            String number = ordinal.group(1);
            number = NUMBERS.getOrDefault(number, number);
            return number.matches("\\d{1,2}") ? number + "th" : word;
        }
        return NUMBERS.getOrDefault(word, word);
    }

    /** The dot in "ज़्यादा" and the moon in "पाँच" are often left out, so both are written the simple way here. */
    private static String simpleSpelling(String text) {
        return text.replace("\u093C", "").replace('\u0901', '\u0902');
    }
}

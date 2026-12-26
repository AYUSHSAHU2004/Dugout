package com.krikbuzz.moderation;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TextNormalizerTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            Kohinoor WIN          | kohinoor win
            ｗｉｄｅ               | wide
            sooooo close          | soo close
            b\u200Ba\u2060d       | bad
            b@d sh0t              | bad shot
            1d10t!                | idiot!
            sh!p                  | ship
            need 455 off 100      | need 455 off 100
            he\u2019ll win        | he'll win
            मार्\u200Dक           | मार्क
            हरामज़ादा             | हरामजादा
            """)
    void undoesTricks(String text, String expected) {
        assertThat(TextNormalizer.normalize(text)).isEqualTo(expected);
    }
}

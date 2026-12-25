package com.krikbuzz.auth;

import com.krikbuzz.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/** Checks and cleans what a user typed. Each method throws a 400 if the value is not allowed. */
public final class AccountRules {

    // something@domain.tld, with no spaces or control characters.
    private static final Pattern EMAIL =
            Pattern.compile("[^\\s@\\p{Cntrl}]+@[^\\s@\\p{Cntrl}.]+(\\.[^\\s@\\p{Cntrl}.]+)+");

    private AccountRules() {
    }

    public static String cleanEmail(String email) {
        String clean = email == null ? "" : email.strip().toLowerCase(Locale.ROOT);
        if (clean.length() > 254 || !EMAIL.matcher(clean).matches()) {
            throw invalid("Enter a valid email address.");
        }
        return clean;
    }

    public static String cleanName(String name) {
        String clean = name == null ? "" : name.strip();
        boolean hasControlCharacter = clean.chars().anyMatch(Character::isISOControl);
        if (clean.isEmpty() || clean.length() > 50 || hasControlCharacter) {
            throw invalid("Name must be 1 to 50 characters.");
        }
        return clean;
    }

    public static void checkNewPassword(String password) {
        if (password == null || password.length() < 8) {
            throw invalid("Password must be at least 8 characters.");
        }
        // BCrypt only uses the first 72 bytes. Some characters, such as emoji, are several bytes.
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw invalid("Password must be at most 72 bytes.");
        }
    }

    public static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
    }
}

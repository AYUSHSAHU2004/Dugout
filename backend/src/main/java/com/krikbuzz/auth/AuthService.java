package com.krikbuzz.auth;

import com.krikbuzz.web.ApiException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final LoginRateLimiter rateLimiter;
    private final String unusedHash;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, JwtService jwtService,
                       LoginRateLimiter rateLimiter) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.rateLimiter = rateLimiter;
        this.unusedHash = passwordEncoder.encode("no account has this hash");
    }

    public AuthResponse signup(SignupRequest request) {
        String email = AccountRules.cleanEmail(request.email());
        String name = AccountRules.cleanName(request.name());
        AccountRules.checkNewPassword(request.password());

        User user = new User(email, passwordEncoder.encode(request.password()), name);
        try {
            users.save(user);
        } catch (DataIntegrityViolationException e) {
            // The unique index decides, so two signups at the same moment cannot both succeed.
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_TAKEN", "An account with this email already exists.");
        }
        return response(user);
    }

    public AuthResponse login(LoginRequest request, String ip) {
        String email = AccountRules.cleanEmail(request.email());
        if (request.password() == null || request.password().isEmpty()) {
            throw AccountRules.invalid("Enter your password.");
        }
        rateLimiter.check(ip, email);

        User user = users.findByLowercaseEmail(email).orElse(null);
        // Check a hash even if the email is unknown. Otherwise the faster answer would give that away.
        String hash = user == null ? unusedHash : user.getPasswordHash();
        boolean passwordMatches = passwordEncoder.matches(request.password(), hash);

        if (user == null || !passwordMatches) {
            rateLimiter.recordFailure(ip, email);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Wrong email or password.");
        }
        return response(user);
    }

    private AuthResponse response(User user) {
        UserResponse body = new UserResponse(user.getId(), user.getEmail(), user.getName(), user.getRole());
        return new AuthResponse(jwtService.createToken(user), body);
    }
}

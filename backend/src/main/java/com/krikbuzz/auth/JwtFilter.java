package com.krikbuzz.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Locale;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Reads "Authorization: Bearer token" and tells Spring Security who is calling.
 * A bad token is treated like no token: protected paths answer 401 and public paths still work.
 */
public class JwtFilter extends OncePerRequestFilter {

    private final JwtService jwtService;

    public JwtFilter(JwtService jwtService) {
        this.jwtService = jwtService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            try {
                logIn(jwtService.read(header.substring("Bearer ".length())));
            } catch (JwtException e) {
                logger.debug("Ignoring a bad token", e);
            }
        }
        chain.doFilter(request, response);
    }

    private void logIn(Jwt token) {
        Long userId = Long.valueOf(token.getSubject());
        // Spring's hasRole("ADMIN") looks for an authority called ROLE_ADMIN.
        String authority = "ROLE_" + token.getClaimAsString("role").toUpperCase(Locale.ROOT);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                userId, null, List.of(new SimpleGrantedAuthority(authority))));
    }
}

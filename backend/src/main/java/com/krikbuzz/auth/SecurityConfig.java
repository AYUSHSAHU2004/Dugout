package com.krikbuzz.auth;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

@Configuration
public class SecurityConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return new OwnThreadPasswordEncoder(new BCryptPasswordEncoder(10));
    }

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            JwtService jwtService,
            @Qualifier("handlerExceptionResolver") HandlerExceptionResolver errors) {
        http
                // CSRF attacks rely on cookies. We use a header instead, so there is nothing to protect.
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(rules -> rules
                        .requestMatchers("/api/matches/*/simulate").hasRole("ADMIN")
                        // Counts only, no names. This must come before the rule for all other predictions.
                        .requestMatchers(HttpMethod.GET, "/api/matches/*/predictions/pulse").permitAll()
                        .requestMatchers("/api/matches/*/predictions/**").authenticated()
                        // Everybody may read the chat.
                        .requestMatchers(HttpMethod.POST, "/api/matches/*/chat").authenticated()
                        .anyRequest().permitAll())
                // JwtFilter is not a bean, because Spring Boot would then also run it a second time by itself.
                .addFilterBefore(new JwtFilter(jwtService), AuthorizationFilter.class)
                // Security errors happen before any controller. Pass them to GlobalExceptionHandler.
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint((request, response, e) ->
                                errors.resolveException(request, response, null, e))
                        .accessDeniedHandler((request, response, e) ->
                                errors.resolveException(request, response, null, e)));
        return http.build();
    }
}

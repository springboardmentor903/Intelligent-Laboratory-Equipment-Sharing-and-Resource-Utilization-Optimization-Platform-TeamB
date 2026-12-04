package com.campus.lab_resource_platform.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Verifies Clerk session JWTs against Clerk's JWKS endpoint, validating signature,
 * expiration, issuer, and optional authorized party (azp) constraints.
 */
@Component
public class ClerkJwtVerifier {

    private static final Logger log = LoggerFactory.getLogger(ClerkJwtVerifier.class);

    private final JwtDecoder jwtDecoder;
    private final String issuer;

    @Autowired
    public ClerkJwtVerifier(
            @Value("${app.clerk.issuer:}") String issuer,
            @Value("${app.clerk.jwks-url:}") String jwksUrl,
            @Value("${app.clerk.authorized-parties:}") String authorizedParties) {
        this.issuer = issuer != null ? issuer.trim().replaceAll("/+$", "") : "";
        String resolvedJwksUrl = resolveJwksUrl(this.issuer, jwksUrl);
        if (!StringUtils.hasText(resolvedJwksUrl)) {
            this.jwtDecoder = null;
            log.info("Clerk JWKS URL not configured; Clerk JWT verification is inactive.");
        } else {
            NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(resolvedJwksUrl).build();
            decoder.setJwtValidator(buildValidator(this.issuer, parseAuthorizedParties(authorizedParties)));
            this.jwtDecoder = decoder;
        }
    }

    ClerkJwtVerifier(JwtDecoder jwtDecoder, String issuer) {
        this.jwtDecoder = jwtDecoder;
        this.issuer = issuer != null ? issuer.trim().replaceAll("/+$", "") : "";
    }

    public boolean isConfigured() {
        return jwtDecoder != null;
    }

    public Jwt verify(String token) throws JwtException {
        if (jwtDecoder == null) {
            throw new JwtException("Clerk JWT verifier is not configured");
        }
        return jwtDecoder.decode(token);
    }

    static OAuth2TokenValidator<Jwt> buildValidator(String issuer, Set<String> allowedParties) {
        List<OAuth2TokenValidator<Jwt>> validators = new ArrayList<>();
        if (StringUtils.hasText(issuer)) {
            validators.add(JwtValidators.createDefaultWithIssuer(issuer));
        } else {
            validators.add(JwtValidators.createDefault());
        }
        if (allowedParties != null && !allowedParties.isEmpty()) {
            validators.add(jwt -> {
                String azp = jwt.getClaimAsString("azp");
                if (StringUtils.hasText(azp) && allowedParties.contains(azp.trim())) {
                    return OAuth2TokenValidatorResult.success();
                }
                List<String> aud = jwt.getAudience();
                if (aud != null && aud.stream().anyMatch(allowedParties::contains)) {
                    return OAuth2TokenValidatorResult.success();
                }
                return OAuth2TokenValidatorResult.failure(
                        new OAuth2Error("invalid_token", "Token authorized party (azp) is not allowed", null));
            });
        }
        return new DelegatingOAuth2TokenValidator<>(validators);
    }

    private static String resolveJwksUrl(String issuer, String jwksUrl) {
        if (StringUtils.hasText(jwksUrl)) {
            return jwksUrl.trim();
        }
        if (StringUtils.hasText(issuer)) {
            return issuer + "/.well-known/jwks.json";
        }
        return "";
    }

    private static Set<String> parseAuthorizedParties(String raw) {
        if (!StringUtils.hasText(raw)) {
            return Set.of();
        }
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(StringUtils::hasText)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }
}

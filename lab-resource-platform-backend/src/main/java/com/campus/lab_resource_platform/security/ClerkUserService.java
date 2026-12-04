package com.campus.lab_resource_platform.security;

import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Maps verified Clerk session JWTs to PostgreSQL {@link User} records while keeping
 * PostgreSQL as the source of truth for roles and authorization.
 */
@Service
public class ClerkUserService {

    private static final Logger log = LoggerFactory.getLogger(ClerkUserService.class);

    private final UserRepository userRepository;
    private final RestClient restClient;
    private final String clerkSecretKey;

    @Autowired
    public ClerkUserService(
            UserRepository userRepository,
            @Value("${app.clerk.secret-key:}") String clerkSecretKey) {
        this.userRepository = userRepository;
        this.clerkSecretKey = clerkSecretKey != null ? clerkSecretKey.trim() : "";

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofSeconds(5));
        this.restClient = RestClient.builder()
                .baseUrl("https://api.clerk.com")
                .requestFactory(requestFactory)
                .build();
    }

    ClerkUserService(UserRepository userRepository, RestClient restClient, String clerkSecretKey) {
        this.userRepository = userRepository;
        this.restClient = restClient;
        this.clerkSecretKey = clerkSecretKey != null ? clerkSecretKey.trim() : "";
    }

    @Transactional
    public User resolveOrProvisionUser(Jwt jwt) {
        String clerkUserId = jwt.getSubject();
        if (!StringUtils.hasText(clerkUserId)) {
            throw new JwtException("Clerk token is missing subject (sub)");
        }

        Optional<User> byClerkId = userRepository.findByClerkUserId(clerkUserId);
        if (byClerkId.isPresent()) {
            User existing = byClerkId.get();
            existing.setLastLoginAt(Instant.now());
            return userRepository.save(existing);
        }

        ClerkProfile profile = extractProfileFromJwt(jwt);
        if (!StringUtils.hasText(profile.email())) {
            profile = fetchProfileFromClerkApi(clerkUserId);
        }

        if (!StringUtils.hasText(profile.email())) {
            throw new JwtException(
                    "Unable to determine verified email from Clerk token. "
                            + "Add 'email' to Clerk session token claims or configure CLERK_SECRET_KEY.");
        }

        if (!profile.emailVerified()) {
            throw new JwtException("Clerk email is not verified.");
        }

        String normalizedEmail = profile.email().trim().toLowerCase(Locale.ROOT);
        String resolvedName = StringUtils.hasText(profile.fullName())
                ? profile.fullName().trim()
                : normalizedEmail.substring(0, normalizedEmail.indexOf('@'));
        String resolvedPicture = StringUtils.hasText(profile.pictureUrl()) ? profile.pictureUrl().trim() : null;

        User user = userRepository.findByEmail(normalizedEmail)
                .map(existing -> {
                    if (!StringUtils.hasText(existing.getClerkUserId())) {
                        existing.setClerkUserId(clerkUserId);
                    }
                    if (!StringUtils.hasText(existing.getProfileImageUrl()) && resolvedPicture != null) {
                        existing.setProfileImageUrl(resolvedPicture);
                    }
                    existing.setEmailVerified(true);
                    existing.setLastLoginAt(Instant.now());
                    // Preserve existing PostgreSQL role without overwriting!
                    return existing;
                })
                .orElseGet(() -> {
                    User created = new User();
                    created.setClerkUserId(clerkUserId);
                    created.setEmail(normalizedEmail);
                    created.setFullName(resolvedName);
                    created.setProfileImageUrl(resolvedPicture);
                    created.setAuthProvider(User.AuthProvider.GOOGLE);
                    created.setEmailVerified(true);
                    created.setActive(true);
                    created.setRole(User.Role.RESEARCHER_STUDENT);
                    created.setLastLoginAt(Instant.now());
                    return created;
                });

        return userRepository.save(user);
    }

    private ClerkProfile extractProfileFromJwt(Jwt jwt) {
        String email = firstNonBlank(
                jwt.getClaimAsString("email"),
                jwt.getClaimAsString("email_address"),
                jwt.getClaimAsString("primary_email"));

        Object verifiedClaim = jwt.getClaim("email_verified");
        boolean verified = verifiedClaim == null
                || Boolean.TRUE.equals(verifiedClaim)
                || "true".equalsIgnoreCase(String.valueOf(verifiedClaim));

        String name = firstNonBlank(
                jwt.getClaimAsString("name"),
                jwt.getClaimAsString("full_name"),
                combineNames(jwt.getClaimAsString("given_name"), jwt.getClaimAsString("family_name")));

        String picture = firstNonBlank(
                jwt.getClaimAsString("picture"),
                jwt.getClaimAsString("image_url"));

        return new ClerkProfile(email, verified, name, picture);
    }

    @SuppressWarnings("unchecked")
    private ClerkProfile fetchProfileFromClerkApi(String clerkUserId) {
        if (!StringUtils.hasText(clerkSecretKey)) {
            return new ClerkProfile(null, false, null, null);
        }

        try {
            Map<String, Object> body = restClient.get()
                    .uri("/v1/users/{id}", clerkUserId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + clerkSecretKey)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});

            if (body == null) {
                return new ClerkProfile(null, false, null, null);
            }

            String primaryEmailId = body.get("primary_email_address_id") instanceof String s ? s : null;
            String email = null;
            boolean verified = false;

            if (body.get("email_addresses") instanceof List<?> addresses) {
                for (Object item : addresses) {
                    if (!(item instanceof Map<?, ?> addr)) {
                        continue;
                    }
                    String addrId = addr.get("id") instanceof String s ? s : null;
                    String addrVal = addr.get("email_address") instanceof String s ? s : null;
                    boolean isVerified = false;
                    if (addr.get("verification") instanceof Map<?, ?> verification) {
                        Object status = verification.get("status");
                        isVerified = "verified".equalsIgnoreCase(String.valueOf(status));
                    }
                    if (email == null || (primaryEmailId != null && primaryEmailId.equals(addrId))) {
                        email = addrVal;
                        verified = isVerified;
                        if (primaryEmailId != null && primaryEmailId.equals(addrId)) {
                            break;
                        }
                    }
                }
            }

            String fullName = combineNames(
                    body.get("first_name") instanceof String f ? f : null,
                    body.get("last_name") instanceof String l ? l : null);
            String imageUrl = body.get("image_url") instanceof String img ? img : null;

            return new ClerkProfile(email, verified, fullName, imageUrl);
        } catch (Exception ex) {
            log.warn("Failed to resolve Clerk user {} from Clerk API: {}", clerkUserId, ex.getMessage());
            return new ClerkProfile(null, false, null, null);
        }
    }

    private static String combineNames(String first, String last) {
        String f = first != null ? first.trim() : "";
        String l = last != null ? last.trim() : "";
        String combined = (f + " " + l).trim();
        return combined.isEmpty() ? null : combined;
    }

    private static String firstNonBlank(String... candidates) {
        for (String candidate : candidates) {
            if (StringUtils.hasText(candidate)) {
                return candidate.trim();
            }
        }
        return null;
    }

    private record ClerkProfile(String email, boolean emailVerified, String fullName, String pictureUrl) {
    }
}

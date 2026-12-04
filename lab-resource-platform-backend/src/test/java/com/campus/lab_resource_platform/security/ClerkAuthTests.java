package com.campus.lab_resource_platform.security;

import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ClerkAuthTests {

    private static final String ISSUER = "https://clerk.example.com";

    @Mock
    private UserRepository userRepository;

    @Mock
    private JwtService jwtService;

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void validatorAcceptsValidIssuerExpiryAndAuthorizedParty() {
        OAuth2TokenValidator<Jwt> validator = ClerkJwtVerifier.buildValidator(
                ISSUER, Set.of("https://lab-frontend.onrender.com"));

        Jwt jwt = Jwt.withTokenValue("token")
                .header("alg", "RS256")
                .subject("user_123")
                .issuer(ISSUER)
                .claim("azp", "https://lab-frontend.onrender.com")
                .issuedAt(Instant.now().minusSeconds(10))
                .expiresAt(Instant.now().plusSeconds(300))
                .build();

        OAuth2TokenValidatorResult result = validator.validate(jwt);
        assertFalse(result.hasErrors());
    }

    @Test
    void validatorRejectsExpiredWrongIssuerAndDisallowedAzp() {
        OAuth2TokenValidator<Jwt> validator = ClerkJwtVerifier.buildValidator(
                ISSUER, Set.of("https://lab-frontend.onrender.com"));

        Jwt expiredJwt = Jwt.withTokenValue("token")
                .header("alg", "RS256")
                .subject("user_123")
                .issuer(ISSUER)
                .claim("azp", "https://lab-frontend.onrender.com")
                .issuedAt(Instant.now().minusSeconds(600))
                .expiresAt(Instant.now().minusSeconds(120))
                .build();
        assertTrue(validator.validate(expiredJwt).hasErrors());

        Jwt wrongIssuerJwt = Jwt.withTokenValue("token")
                .header("alg", "RS256")
                .subject("user_123")
                .issuer("https://evil.example.com")
                .claim("azp", "https://lab-frontend.onrender.com")
                .issuedAt(Instant.now().minusSeconds(10))
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
        assertTrue(validator.validate(wrongIssuerJwt).hasErrors());

        Jwt wrongAzpJwt = Jwt.withTokenValue("token")
                .header("alg", "RS256")
                .subject("user_123")
                .issuer(ISSUER)
                .claim("azp", "https://unauthorized.example.com")
                .issuedAt(Instant.now().minusSeconds(10))
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
        assertTrue(validator.validate(wrongAzpJwt).hasErrors());
    }

    @Test
    void clerkJwtVerifierRejectsInvalidSignatureUsingRsaJwks() throws Exception {
        RSAKey trustedKey = new RSAKeyGenerator(2048).keyID("trusted-kid").generate();
        RSAKey attackerKey = new RSAKeyGenerator(2048).keyID("trusted-kid").generate();

        // Use a public-key decoder to verify signature locally without network
        NimbusJwtDecoder localDecoder = NimbusJwtDecoder.withPublicKey(trustedKey.toRSAPublicKey()).build();
        localDecoder.setJwtValidator(ClerkJwtVerifier.buildValidator(ISSUER, Set.of()));
        ClerkJwtVerifier verifier = new ClerkJwtVerifier(localDecoder, ISSUER);

        SignedJWT validSigned = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.RS256).keyID("trusted-kid").build(),
                new JWTClaimsSet.Builder()
                        .subject("user_abc")
                        .issuer(ISSUER)
                        .issueTime(new Date())
                        .expirationTime(Date.from(Instant.now().plusSeconds(300)))
                        .build());
        validSigned.sign(new RSASSASigner(trustedKey));

        Jwt verified = verifier.verify(validSigned.serialize());
        assertEquals("user_abc", verified.getSubject());

        SignedJWT forgedSigned = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.RS256).keyID("trusted-kid").build(),
                new JWTClaimsSet.Builder()
                        .subject("user_abc")
                        .issuer(ISSUER)
                        .issueTime(new Date())
                        .expirationTime(Date.from(Instant.now().plusSeconds(300)))
                        .build());
        forgedSigned.sign(new RSASSASigner(attackerKey));

        assertThrows(JwtException.class, () -> verifier.verify(forgedSigned.serialize()));
    }

    @Test
    void clerkUserServicePreservesExistingRoleByClerkUserId() {
        User existing = new User();
        existing.setId(10L);
        existing.setEmail("manager@campus.edu");
        existing.setRole(User.Role.LAB_MANAGER);
        existing.setClerkUserId("user_mgr_1");

        when(userRepository.findByClerkUserId("user_mgr_1")).thenReturn(Optional.of(existing));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        ClerkUserService service = new ClerkUserService(userRepository, RestClient.builder().build(), "");
        Jwt jwt = Jwt.withTokenValue("t")
                .header("alg", "RS256")
                .subject("user_mgr_1")
                .build();

        User resolved = service.resolveOrProvisionUser(jwt);
        assertEquals(User.Role.LAB_MANAGER, resolved.getRole());
        assertEquals("manager@campus.edu", resolved.getEmail());
        verify(userRepository, never()).findByEmail(any());
    }

    @Test
    void clerkUserServiceLinksExistingUserByVerifiedEmailWithoutChangingRole() {
        User existing = new User();
        existing.setId(1L);
        existing.setEmail("admin@campus.edu");
        existing.setRole(User.Role.SYSTEM_ADMINISTRATOR);
        existing.setFullName("System Admin");

        when(userRepository.findByClerkUserId("user_clerk_99")).thenReturn(Optional.empty());
        when(userRepository.findByEmail("admin@campus.edu")).thenReturn(Optional.of(existing));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        ClerkUserService service = new ClerkUserService(userRepository, RestClient.builder().build(), "");
        Jwt jwt = Jwt.withTokenValue("t")
                .header("alg", "RS256")
                .subject("user_clerk_99")
                .claim("email", "admin@campus.edu")
                .claim("email_verified", true)
                .build();

        User resolved = service.resolveOrProvisionUser(jwt);
        assertEquals(User.Role.SYSTEM_ADMINISTRATOR, resolved.getRole());
        assertEquals("user_clerk_99", resolved.getClerkUserId());
        assertEquals(1L, resolved.getId());
    }

    @Test
    void clerkUserServiceProvisionsNewUserAsResearcherStudentOnly() {
        when(userRepository.findByClerkUserId("user_new_1")).thenReturn(Optional.empty());
        when(userRepository.findByEmail("newstudent@campus.edu")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        ClerkUserService service = new ClerkUserService(userRepository, RestClient.builder().build(), "");
        Jwt jwt = Jwt.withTokenValue("t")
                .header("alg", "RS256")
                .subject("user_new_1")
                .claim("email", "newstudent@campus.edu")
                .claim("email_verified", true)
                .claim("name", "New Student")
                .build();

        User resolved = service.resolveOrProvisionUser(jwt);
        assertEquals(User.Role.RESEARCHER_STUDENT, resolved.getRole());
        assertEquals(User.AuthProvider.GOOGLE, resolved.getAuthProvider());
        assertEquals("user_new_1", resolved.getClerkUserId());
        assertTrue(resolved.isActive());
    }

    @Test
    void clerkUserServiceRejectsUnverifiedEmail() {
        when(userRepository.findByClerkUserId("user_unverified")).thenReturn(Optional.empty());

        ClerkUserService service = new ClerkUserService(userRepository, RestClient.builder().build(), "");
        Jwt jwt = Jwt.withTokenValue("t")
                .header("alg", "RS256")
                .subject("user_unverified")
                .claim("email", "unverified@campus.edu")
                .claim("email_verified", false)
                .build();

        assertThrows(JwtException.class, () -> service.resolveOrProvisionUser(jwt));
        verify(userRepository, never()).save(any());
    }

    @Test
    void jwtFilterAuthenticatesValidClerkTokenAndRejectsInvalidToken() throws Exception {
        ClerkJwtVerifier verifier = mock(ClerkJwtVerifier.class);
        ClerkUserService clerkUserService = mock(ClerkUserService.class);
        JwtFilter filter = new JwtFilter(jwtService, userRepository, verifier, clerkUserService);

        when(jwtService.validateToken("invalid.clerk.jwt")).thenReturn(false);
        when(verifier.isConfigured()).thenReturn(true);
        when(verifier.verify("invalid.clerk.jwt")).thenThrow(new JwtException("expired"));

        MockHttpServletRequest badReq = new MockHttpServletRequest();
        badReq.addHeader("Authorization", "Bearer invalid.clerk.jwt");
        MockHttpServletResponse badRes = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(badReq, badRes, chain);
        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(chain).doFilter(badReq, badRes);

        Jwt validJwt = Jwt.withTokenValue("valid.clerk.jwt")
                .header("alg", "RS256")
                .subject("user_ok")
                .build();
        User dbUser = new User();
        dbUser.setEmail("tech@campus.edu");
        dbUser.setRole(User.Role.LAB_TECHNICIAN);
        dbUser.setActive(true);

        when(jwtService.validateToken("valid.clerk.jwt")).thenReturn(false);
        when(verifier.verify("valid.clerk.jwt")).thenReturn(validJwt);
        when(clerkUserService.resolveOrProvisionUser(validJwt)).thenReturn(dbUser);

        MockHttpServletRequest okReq = new MockHttpServletRequest();
        okReq.addHeader("Authorization", "Bearer valid.clerk.jwt");
        MockHttpServletResponse okRes = new MockHttpServletResponse();

        filter.doFilter(okReq, okRes, chain);
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        assertNotNull(auth);
        assertEquals("tech@campus.edu", auth.getName());
        assertEquals(List.of("ROLE_LAB_TECHNICIAN"),
                auth.getAuthorities().stream().map(a -> a.getAuthority()).toList());
    }
}

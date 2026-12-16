package com.freshmeat.controller;

import com.freshmeat.config.SecurityConfig;
import com.freshmeat.entity.OtpVerification;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.repository.CartRepository;
import com.freshmeat.repository.DeliveryAddressRepository;
import com.freshmeat.repository.OtpVerificationRepository;
import com.freshmeat.repository.PasswordResetTokenRepository;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.security.CustomUserDetailsService;
import com.freshmeat.security.JwtAuthFilter;
import com.freshmeat.security.JwtUtil;
import com.freshmeat.service.AuthService;
import com.freshmeat.service.ConfigurableSmsProvider;
import com.freshmeat.service.FileStorageService;
import com.freshmeat.service.OtpService;
import com.freshmeat.service.RateLimitService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.data.mongo.MongoDataAutoConfiguration;
import org.springframework.boot.autoconfigure.mongo.MongoAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@SpringBootTest(
        classes = Port8082StartupTest.TestConfig.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT
)
@TestPropertySource(properties = {
        "app.jwt.secret=freshmeat-test-jwt-secret-key-that-is-long-enough-for-hs256",
        "app.jwt.expiration=86400000",
        "app.otp.dev-mode=true",
        "app.cookie.secure=false",
        "app.upload.path=uploads/products"
})
class Port8082StartupTest {

    @Configuration
    @EnableAutoConfiguration(exclude = {MongoAutoConfiguration.class, MongoDataAutoConfiguration.class})
    @Import({
            AuthController.class,
            ProfileController.class,
            SecurityConfig.class,
            JwtAuthFilter.class,
            JwtUtil.class,
            CustomUserDetailsService.class,
            AuthService.class,
            OtpService.class,
            RateLimitService.class,
            ConfigurableSmsProvider.class
    })
    static class TestConfig {
    }

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @MockitoBean
    private UserRepository userRepository;

    @MockitoBean
    private CartRepository cartRepository;

    @MockitoBean
    private DeliveryAddressRepository deliveryAddressRepository;

    @MockitoBean
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @MockitoBean
    private OtpVerificationRepository otpVerificationRepository;

    @MockitoBean
    private FileStorageService fileStorageService;

    private User customer;

    @BeforeEach
    void setUp() {
        customer = new User();
        customer.setId(55L);
        customer.setPhone("9876543210");
        customer.setName("Port8082 User");
        customer.setPassword(null);
        customer.setRole(Role.CUSTOMER);
        customer.setEnabled(true);
        customer.setMobileVerified(true);
        customer.setTokenVersion(1);
    }

    @Test
    void tomcatBootsOn8082AndPasswordlessOtpFlowRespondsOverHttp() throws Exception {
        OtpVerification otpRecord = new OtpVerification();
        otpRecord.setMobileNumber("9876543210");
        otpRecord.setPurpose("LOGIN");
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        otpRecord.setOtpHash(HexFormat.of().formatHex(md.digest("9876543210:LOGIN:7391".getBytes(StandardCharsets.UTF_8))));
        otpRecord.setExpiresAt(LocalDateTime.now().plusMinutes(5));
        otpRecord.setAttempts(0);
        otpRecord.setMaxAttempts(5);
        otpRecord.setUsed(false);

        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));
        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(otpVerificationRepository.findTopByMobileNumberAndPurposeOrderByCreatedAtDesc("9876543210", "LOGIN"))
                .thenReturn(Optional.of(otpRecord));
        when(deliveryAddressRepository.findByUserIdOrderByIsDefaultDescCreatedAtDesc(55L))
                .thenReturn(Collections.emptyList());

        String baseUrl = "http://localhost:" + port;

        // 1. Unauthenticated /api/profile returns 401
        ResponseEntity<Map> unauthProfile = restTemplate.getForEntity(baseUrl + "/api/profile", Map.class);
        assertEquals(HttpStatus.UNAUTHORIZED, unauthProfile.getStatusCode());

        // 2. POST /api/auth/customer/send-otp returns 200
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        ResponseEntity<Map> sendRes = restTemplate.postForEntity(
                baseUrl + "/api/auth/customer/send-otp",
                new HttpEntity<>("{\"mobileNumber\":\"9876543210\"}", headers),
                Map.class);
        assertEquals(HttpStatus.OK, sendRes.getStatusCode());

        // 3. POST /api/auth/customer/verify-otp returns 200 + JWT
        ResponseEntity<Map> verifyRes = restTemplate.postForEntity(
                baseUrl + "/api/auth/customer/verify-otp",
                new HttpEntity<>("{\"mobileNumber\":\"9876543210\",\"otp\":\"7391\"}", headers),
                Map.class);
        assertEquals(HttpStatus.OK, verifyRes.getStatusCode());

        Map<?, ?> auth = (Map<?, ?>) verifyRes.getBody().get("data");
        String token = (String) auth.get("token");
        assertNotNull(token);

        // 4. Authenticated GET /api/profile with Bearer token returns 200
        HttpHeaders bearerHeaders = new HttpHeaders();
        bearerHeaders.setBearerAuth(token);
        ResponseEntity<Map> profileRes = restTemplate.exchange(
                baseUrl + "/api/profile",
                HttpMethod.GET,
                new HttpEntity<>(bearerHeaders),
                Map.class);
        assertEquals(HttpStatus.OK, profileRes.getStatusCode());
        Map<?, ?> profileData = (Map<?, ?>) profileRes.getBody().get("data");
        assertEquals("9876543210", profileData.get("phone"));
    }
}

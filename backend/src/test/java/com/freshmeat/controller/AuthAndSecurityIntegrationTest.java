package com.freshmeat.controller;

import com.freshmeat.config.SecurityConfig;
import com.freshmeat.controller.admin.AdminAccountController;
import com.freshmeat.controller.admin.AdminDashboardController;
import com.freshmeat.dto.AdminDashboardDTO;
import com.freshmeat.entity.AdminLoginHistory;
import com.freshmeat.entity.OtpVerification;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.repository.AdminLoginHistoryRepository;
import com.freshmeat.repository.CartRepository;
import com.freshmeat.repository.DeliveryAddressRepository;
import com.freshmeat.repository.OtpVerificationRepository;
import com.freshmeat.repository.PasswordResetTokenRepository;
import com.freshmeat.repository.PaymentSessionRepository;
import com.freshmeat.repository.SequenceGenerator;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.security.CustomUserDetailsService;
import com.freshmeat.security.JwtAuthFilter;
import com.freshmeat.security.JwtUtil;
import com.freshmeat.service.AdminAccountService;
import com.freshmeat.service.AdminService;
import com.freshmeat.service.AuthService;
import com.freshmeat.service.ConfigurableSmsProvider;
import com.freshmeat.service.EmailNotificationService;
import com.freshmeat.service.FileStorageService;
import com.freshmeat.service.OrderService;
import com.freshmeat.service.OtpService;
import com.freshmeat.service.PaymentGatewayService;
import com.freshmeat.service.RateLimitService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.HexFormat;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = {AuthController.class, ProfileController.class, PaymentController.class, AdminDashboardController.class, AdminAccountController.class})
@Import({
        SecurityConfig.class,
        JwtAuthFilter.class,
        JwtUtil.class,
        CustomUserDetailsService.class,
        AuthService.class,
        AdminAccountService.class,
        OtpService.class,
        RateLimitService.class,
        ConfigurableSmsProvider.class,
        PaymentGatewayService.class
})
@TestPropertySource(properties = {
        "app.jwt.secret=freshmeat-test-jwt-secret-key-that-is-long-enough-for-hs256",
        "app.jwt.expiration=86400000",
        "app.otp.dev-mode=true",
        "app.cookie.secure=false"
})
class AuthAndSecurityIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private PasswordEncoder passwordEncoder;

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

    @MockitoBean
    private OrderService orderService;

    @MockitoBean
    private PaymentSessionRepository paymentSessionRepository;

    @MockitoBean
    private SequenceGenerator sequenceGenerator;

    @MockitoBean
    private AdminService adminService;

    @MockitoBean
    private AdminLoginHistoryRepository adminLoginHistoryRepository;

    @MockitoBean
    private EmailNotificationService emailNotificationService;

    private User customer;

    @BeforeEach
    void setUp() {
        customer = new User();
        customer.setId(10L);
        customer.setPhone("9876543210");
        customer.setName("Test Customer");
        customer.setPassword(null); // Passwordless customer
        customer.setRole(Role.CUSTOMER);
        customer.setEnabled(true);
        customer.setMobileVerified(true);
        customer.setTokenVersion(1);
    }

    @Test
    void sendOtpEndpointIsPublicAndReturns30sCooldown() throws Exception {
        when(userRepository.findByPhone("9988776655")).thenReturn(Optional.empty());
        when(otpVerificationRepository.findTopByMobileNumberAndPurposeOrderByCreatedAtDesc("9988776655", "LOGIN"))
                .thenReturn(Optional.empty());

        mockMvc.perform(post("/api/auth/customer/send-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mobileNumber\":\"9988776655\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.mobileNumber").value("9988776655"))
                .andExpect(jsonPath("$.data.resendCooldownSeconds").value(30));
    }

    @Test
    void verifyOtpAuthenticatesPasswordlessCustomerAndSetsCookie() throws Exception {
        OtpVerification record = new OtpVerification();
        record.setMobileNumber("9876543210");
        record.setPurpose("LOGIN");
        record.setOtpHash(sha256("9876543210:LOGIN:4821"));
        record.setExpiresAt(LocalDateTime.now().plusMinutes(5));
        record.setAttempts(0);
        record.setMaxAttempts(5);
        record.setUsed(false);

        when(otpVerificationRepository.findTopByMobileNumberAndPurposeOrderByCreatedAtDesc("9876543210", "LOGIN"))
                .thenReturn(Optional.of(record));
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        mockMvc.perform(post("/api/auth/customer/verify-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mobileNumber\":\"9876543210\",\"otp\":\"4821\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.token").isNotEmpty())
                .andExpect(jsonPath("$.data.role").value("CUSTOMER"))
                .andExpect(cookie().exists(JwtAuthFilter.CUSTOMER_SESSION_COOKIE));
    }

    @Test
    void profileRequiresAuthAndAcceptsPasswordlessCustomerToken() throws Exception {
        mockMvc.perform(get("/api/profile"))
                .andExpect(status().isUnauthorized());

        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));
        when(deliveryAddressRepository.findByUserIdOrderByIsDefaultDescCreatedAtDesc(10L))
                .thenReturn(Collections.emptyList());

        String token = jwtUtil.generateToken(10L, "9876543210", "CUSTOMER", 1);

        mockMvc.perform(get("/api/profile")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.phone").value("9876543210"))
                .andExpect(jsonPath("$.data.name").value("Test Customer"));

        mockMvc.perform(get("/api/profile")
                        .cookie(new Cookie(JwtAuthFilter.CUSTOMER_SESSION_COOKIE, token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.phone").value("9876543210"));
    }

    @Test
    void adminEndpointsRejectCustomerToken() throws Exception {
        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));

        String token = jwtUtil.generateToken(10L, "9876543210", "CUSTOMER", 1);

        mockMvc.perform(get("/api/admin/customers")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    @Test
    void paymentConfigRequiresAuthAndReturnsConfiguredMethods() throws Exception {
        mockMvc.perform(get("/api/payments/config"))
                .andExpect(status().isUnauthorized());

        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));

        String token = jwtUtil.generateToken(10L, "9876543210", "CUSTOMER", 1);

        mockMvc.perform(get("/api/payments/config")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.gateway").value("cod_only"))
                .andExpect(jsonPath("$.data.codEnabled").value(true))
                .andExpect(jsonPath("$.data.onlineEnabled").value(false))
                .andExpect(jsonPath("$.data.supportedMethods[0]").value("CASH_ON_DELIVERY"));
    }

    @Test
    void publicAdminSetupEndpointsAreDisabled() throws Exception {
        mockMvc.perform(get("/api/auth/admin/setup/required"))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/auth/admin/setup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Test\",\"email\":\"a@b.com\",\"password\":\"123456\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void adminLoginRejectsDeliveryBoyAndCustomerAccounts() throws Exception {
        User deliveryBoy = new User();
        deliveryBoy.setId(20L);
        deliveryBoy.setName("Ravi Kumar");
        deliveryBoy.setEmail("ravi@freshmeat.example");
        deliveryBoy.setPhone("9812345678");
        deliveryBoy.setPassword(passwordEncoder.encode("delivery123"));
        deliveryBoy.setRole(Role.DELIVERY_BOY);
        deliveryBoy.setEnabled(true);
        deliveryBoy.setTokenVersion(1);

        when(userRepository.findByEmailIgnoreCase("ravi@freshmeat.example")).thenReturn(Optional.of(deliveryBoy));

        mockMvc.perform(post("/api/auth/admin/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "ravi@freshmeat.example",
                                  "password": "delivery123"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Access denied. Administrator account required."));

        User customerWithPassword = new User();
        customerWithPassword.setId(21L);
        customerWithPassword.setName("Customer User");
        customerWithPassword.setEmail("cust@freshmeat.example");
        customerWithPassword.setPhone("9876500000");
        customerWithPassword.setPassword(passwordEncoder.encode("custpass123"));
        customerWithPassword.setRole(Role.CUSTOMER);
        customerWithPassword.setEnabled(true);
        customerWithPassword.setTokenVersion(1);

        when(userRepository.findByEmailIgnoreCase("cust@freshmeat.example")).thenReturn(Optional.of(customerWithPassword));

        mockMvc.perform(post("/api/auth/admin/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "cust@freshmeat.example",
                                  "password": "custpass123"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Access denied. Administrator account required."));
    }

    @Test
    void adminCanLoginAndAccessDashboardAndProfileCannotEscalateRole() throws Exception {
        User admin = new User();
        admin.setId(99L);
        admin.setName("Site Admin");
        admin.setEmail("admin@freshmeat.example");
        admin.setPhone("9876543211");
        admin.setPassword(passwordEncoder.encode("StrongPassword1!"));
        admin.setRole(Role.ADMIN);
        admin.setEnabled(true);
        admin.setTokenVersion(1);

        when(userRepository.findByEmailIgnoreCase("admin@freshmeat.example")).thenReturn(Optional.of(admin));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(adminService.getDashboardData()).thenReturn(new AdminDashboardDTO());

        // Unauthenticated admin dashboard request returns 401
        mockMvc.perform(get("/api/admin/dashboard"))
                .andExpect(status().isUnauthorized());

        String loginResponse = mockMvc.perform(post("/api/auth/admin/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "admin@freshmeat.example",
                                  "password": "StrongPassword1!"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.role").value("ADMIN"))
                .andExpect(jsonPath("$.data.token").isNotEmpty())
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andReturn()
                .getResponse()
                .getContentAsString();

        String token = com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                .readTree(loginResponse)
                .path("data")
                .path("token")
                .asText();

        mockMvc.perform(get("/api/admin/dashboard")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        // Customer cannot escalate role via PUT /api/profile
        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));
        String customerToken = jwtUtil.generateToken(10L, "9876543210", "CUSTOMER", 1);

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/profile")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Updated Customer",
                                  "role": "ADMIN"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.data.password").doesNotExist());
    }

    @Test
    void adminAccountSettingsRejectsNonAdminAndRevokesExistingSessionsOnPasswordChangeAndLogoutAll() throws Exception {
        User admin = new User();
        admin.setId(99L);
        admin.setName("Site Admin");
        admin.setEmail("admin@freshmeat.example");
        admin.setPhone("9876543211");
        admin.setPassword(passwordEncoder.encode("StrongPassword1!"));
        admin.setRole(Role.ADMIN);
        admin.setEnabled(true);
        admin.setTokenVersion(1);

        when(userRepository.findByEmailIgnoreCase("admin@freshmeat.example")).thenReturn(Optional.of(admin));
        when(userRepository.countByRole(Role.ADMIN)).thenReturn(1L);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(adminLoginHistoryRepository.save(any(AdminLoginHistory.class))).thenAnswer(inv -> {
            AdminLoginHistory h = inv.getArgument(0);
            h.setId(1L);
            return h;
        });

        // Customer and Delivery Boy must be rejected from /api/admin/account
        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));
        String customerToken = jwtUtil.generateToken(10L, "9876543210", "CUSTOMER", 1);
        mockMvc.perform(get("/api/admin/account")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        User deliveryBoy = new User();
        deliveryBoy.setId(20L);
        deliveryBoy.setEmail("ravi@freshmeat.example");
        deliveryBoy.setRole(Role.DELIVERY_BOY);
        deliveryBoy.setEnabled(true);
        deliveryBoy.setTokenVersion(1);
        when(userRepository.findByEmailIgnoreCase("ravi@freshmeat.example")).thenReturn(Optional.of(deliveryBoy));
        String deliveryToken = jwtUtil.generateToken(20L, "ravi@freshmeat.example", "DELIVERY_BOY", 1);
        mockMvc.perform(get("/api/admin/account")
                        .header("Authorization", "Bearer " + deliveryToken))
                .andExpect(status().isForbidden());

        // Admin logs in
        String loginResponse = mockMvc.perform(post("/api/auth/admin/login")
                        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "admin@freshmeat.example",
                                  "password": "StrongPassword1!"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.token").isNotEmpty())
                .andReturn().getResponse().getContentAsString();

        String adminToken = com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                .readTree(loginResponse).path("data").path("token").asText();

        org.mockito.Mockito.verify(emailNotificationService, org.mockito.Mockito.times(1))
                .sendAdminLoginAlertAsync(any(User.class), any(AdminLoginHistory.class));

        // Change password -> revokes existing JWT (increments tokenVersion to 2)
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/admin/account/password")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "currentPassword": "StrongPassword1!",
                                  "newPassword": "NewStrongPass2@",
                                  "confirmPassword": "NewStrongPass2@"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        // Old token (tokenVersion=1) is now rejected with 401
        mockMvc.perform(get("/api/admin/account")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isUnauthorized());

        // Fresh token (tokenVersion=2) works, and logout-all revokes it to tokenVersion=3
        String freshToken = jwtUtil.generateToken(99L, "admin@freshmeat.example", "ADMIN", 2);
        mockMvc.perform(post("/api/admin/account/logout-all")
                        .header("Authorization", "Bearer " + freshToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        mockMvc.perform(get("/api/admin/account")
                        .header("Authorization", "Bearer " + freshToken))
                .andExpect(status().isUnauthorized());
    }

    private static String sha256(String value) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
    }
}

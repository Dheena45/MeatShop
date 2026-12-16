package com.freshmeat.service;

import com.freshmeat.dto.AuthResponse;
import com.freshmeat.dto.SendOtpResponse;
import com.freshmeat.dto.UserDTO;
import com.freshmeat.entity.Cart;
import com.freshmeat.entity.OtpVerification;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.ServiceUnavailableException;
import com.freshmeat.exception.UnauthorizedException;
import com.freshmeat.repository.CartRepository;
import com.freshmeat.repository.DeliveryAddressRepository;
import com.freshmeat.repository.PasswordResetTokenRepository;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.security.JwtUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CustomerAuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private CartRepository cartRepository;

    @Mock
    private DeliveryAddressRepository deliveryAddressRepository;

    @Spy
    private PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @Mock
    private AuthenticationManager authenticationManager;

    @Mock
    private JwtUtil jwtUtil;

    @Mock
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Mock
    private OtpService otpService;

    @Spy
    private RateLimitService rateLimitService = new RateLimitService();

    @InjectMocks
    private AuthService authService;

    private User existingCustomer;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        existingCustomer = new User();
        existingCustomer.setId(42L);
        existingCustomer.setPhone("9876543210");
        existingCustomer.setRole(Role.CUSTOMER);
        existingCustomer.setEnabled(true);
        existingCustomer.setMobileVerified(true);
        existingCustomer.setTokenVersion(1);
    }

    @Test
    void sendOtpGeneratesOtpWith30SecondCooldown() {
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(existingCustomer));

        SendOtpResponse res = authService.sendCustomerOtp("+91 9876543210", "127.0.0.1");

        assertEquals("9876543210", res.getMobileNumber());
        assertEquals(30, res.getResendCooldownSeconds());
        assertEquals(300, res.getExpiresInSeconds());
        verify(otpService).sendOtp("9876543210", OtpVerification.PURPOSE_LOGIN, "127.0.0.1");
    }

    @Test
    void staffAccountRejectedFromCustomerOtpLogin() {
        existingCustomer.setRole(Role.ADMIN);
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(existingCustomer));

        assertThrows(UnauthorizedException.class,
                () -> authService.sendCustomerOtp("9876543210", "127.0.0.1"));
    }

    @Test
    void verifyOtpCreatesPasswordlessCustomerAccountForNewMobile() {
        when(userRepository.findByPhone("9988776655")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(101L);
            return u;
        });
        when(jwtUtil.generateToken(eq(101L), eq("9988776655"), eq("CUSTOMER"), eq(1))).thenReturn("new-jwt");

        AuthResponse auth = authService.verifyCustomerOtp("9988776655", "4821");

        verify(otpService).verifyOtp("9988776655", OtpVerification.PURPOSE_LOGIN, "4821");
        verify(cartRepository).save(any(Cart.class));
        assertEquals("new-jwt", auth.getToken());
        assertEquals("CUSTOMER", auth.getRole());
        assertEquals("9988776655", auth.getPhone());
        assertTrue(Boolean.TRUE.equals(auth.getMobileVerified()));
    }

    @Test
    void verifyOtpLogsInExistingCustomerWithoutDuplicateAccount() {
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(existingCustomer));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(jwtUtil.generateToken(eq(42L), eq("9876543210"), eq("CUSTOMER"), eq(1))).thenReturn("existing-jwt");

        AuthResponse auth = authService.verifyCustomerOtp("9876543210", "1234");

        verify(cartRepository, never()).save(any(Cart.class));
        assertEquals("existing-jwt", auth.getToken());
        assertEquals(42L, auth.getId());
        assertNotNull(existingCustomer.getLastLoginAt());
    }

    @Test
    void updateProfileRejectsUnverifiedMobileChange() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("9876543210", null, Collections.emptyList()));
        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(existingCustomer));

        assertThrows(BadRequestException.class,
                () -> authService.updateProfile("Arun", "arun@example.com", "9988776655", null));
    }

    @Test
    void updateProfileSavesOptionalNameAndEmail() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("9876543210", null, Collections.emptyList()));
        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(existingCustomer));
        when(userRepository.findByEmailIgnoreCase("arun@example.com")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(deliveryAddressRepository.findByUserIdOrderByIsDefaultDescCreatedAtDesc(42L)).thenReturn(Collections.emptyList());

        UserDTO dto = authService.updateProfile("Arun Kumar", "arun@example.com", null, null);

        assertEquals("Arun Kumar", dto.getName());
        assertEquals("arun@example.com", dto.getEmail());
        assertEquals("9876543210", dto.getPhone());
    }

    @Test
    void unconfiguredSmsProviderFailsClearlyWithoutFakeOtp() {
        ConfigurableSmsProvider provider = new ConfigurableSmsProvider();
        assertFalse(provider.isConfigured());
        ServiceUnavailableException ex = assertThrows(ServiceUnavailableException.class,
                () -> provider.sendOtp("+919876543210", "1234", OtpVerification.PURPOSE_LOGIN));
        assertTrue(ex.getMessage().contains("APP_SMS_PROVIDER"));
    }
}

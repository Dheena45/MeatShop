package com.freshmeat.service;

import com.freshmeat.dto.AuthRequest;
import com.freshmeat.dto.AuthResponse;
import com.freshmeat.dto.DeliveryAddressDTO;
import com.freshmeat.dto.SendOtpResponse;
import com.freshmeat.dto.UserDTO;
import com.freshmeat.entity.AdminLoginHistory;
import com.freshmeat.entity.DeliveryAddress;
import com.freshmeat.entity.OtpVerification;
import com.freshmeat.entity.PasswordResetToken;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.DuplicateResourceException;
import com.freshmeat.exception.ForbiddenException;
import com.freshmeat.exception.ResourceNotFoundException;
import com.freshmeat.exception.UnauthorizedException;
import com.freshmeat.repository.AdminLoginHistoryRepository;
import com.freshmeat.repository.CartRepository;
import com.freshmeat.entity.Cart;
import com.freshmeat.repository.DeliveryAddressRepository;
import com.freshmeat.repository.PasswordResetTokenRepository;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.security.JwtUtil;
import com.freshmeat.util.ClientInfoParser;
import com.freshmeat.util.MobileNumberUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int RESET_TOKEN_VALIDITY_MINUTES = 30;
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private CartRepository cartRepository;

    @Autowired
    private DeliveryAddressRepository deliveryAddressRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private AuthenticationManager authenticationManager;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Autowired
    private OtpService otpService;

    @Autowired
    private RateLimitService rateLimitService;

    @Autowired(required = false)
    private AdminLoginHistoryRepository adminLoginHistoryRepository;

    @Autowired(required = false)
    private EmailNotificationService emailNotificationService;

    @Value("${app.base.url:http://localhost:8082}")
    private String baseUrl;

    public AuthResponse login(AuthRequest request) {
        return login(request, null);
    }

    public AuthResponse login(AuthRequest request, String clientIp) {
        User user = authenticateStaffOrUser(request, clientIp, "auth-login");
        user.setLastLoginAt(LocalDateTime.now());
        user = userRepository.save(user);

        String token = jwtUtil.generateToken(user.getId(), principalFor(user), user.getRole().name(), currentTokenVersion(user));
        return toAuthResponse(user, token);
    }

    public AuthResponse adminLogin(AuthRequest request, String clientIp) {
        return adminLogin(request, clientIp, null);
    }

    public AuthResponse adminLogin(AuthRequest request, String clientIp, String userAgent) {
        String email = request.getEmail() == null ? "" : request.getEmail().trim().toLowerCase();
        String ip = (clientIp == null || clientIp.isBlank()) ? "unknown" : clientIp;
        String failedKey = "auth-admin-failed:" + ip + ":" + (email.isBlank() ? "unknown" : email);

        rateLimitService.checkLimit(
                "auth-admin-login:ip:" + ip,
                20,
                Duration.ofMinutes(1),
                "Too many login attempts. Please wait a minute and try again.");
        rateLimitService.checkOnly(
                failedKey,
                5,
                Duration.ofMinutes(15),
                "Too many failed admin login attempts. Please wait 15 minutes before trying again.");

        User user;
        try {
            user = authenticateStaffOrUser(request, ip, "auth-admin-login");
        } catch (AuthenticationException | UnauthorizedException ex) {
            rateLimitService.recordAttempt(failedKey, Duration.ofMinutes(15));
            recordAdminLoginHistory(null, email, ip, userAgent, AdminLoginHistory.STATUS_FAILED, AdminLoginHistory.EMAIL_SKIPPED);
            throw ex;
        }

        if (user.getRole() != Role.ADMIN) {
            rateLimitService.recordAttempt(failedKey, Duration.ofMinutes(15));
            throw new ForbiddenException("Access denied. Administrator account required.");
        }

        rateLimitService.reset(failedKey);
        user.setLastLoginAt(LocalDateTime.now());
        user = userRepository.save(user);

        String token = jwtUtil.generateToken(user.getId(), principalFor(user), user.getRole().name(), currentTokenVersion(user));

        AdminLoginHistory history = recordAdminLoginHistory(
                user.getId(),
                user.getEmail(),
                ip,
                userAgent,
                AdminLoginHistory.STATUS_SUCCESS,
                AdminLoginHistory.EMAIL_PENDING);
        if (emailNotificationService != null && history != null) {
            emailNotificationService.sendAdminLoginAlertAsync(user, history);
        }

        return toAuthResponse(user, token);
    }

    private AdminLoginHistory recordAdminLoginHistory(
            Long adminId,
            String adminEmail,
            String ip,
            String userAgent,
            String loginStatus,
            String emailStatus) {
        if (adminLoginHistoryRepository == null) {
            return null;
        }
        try {
            Long resolvedAdminId = adminId;
            if (resolvedAdminId == null && adminEmail != null && !adminEmail.isBlank()) {
                resolvedAdminId = userRepository.findByEmailIgnoreCase(adminEmail)
                        .filter(u -> u.getRole() == Role.ADMIN)
                        .map(User::getId)
                        .orElse(null);
            }
            AdminLoginHistory entry = new AdminLoginHistory();
            entry.setAdminId(resolvedAdminId);
            entry.setAdminEmail(adminEmail);
            entry.setLoginTimestamp(LocalDateTime.now());
            entry.setIpAddress(ip);
            entry.setDevice(ClientInfoParser.parseDevice(userAgent));
            entry.setBrowser(ClientInfoParser.parseBrowser(userAgent));
            entry.setLoginStatus(loginStatus);
            entry.setEmailNotificationStatus(emailStatus);
            return adminLoginHistoryRepository.save(entry);
        } catch (Exception ex) {
            log.warn("Could not save admin login history: {}", ex.getMessage());
            return null;
        }
    }

    private User authenticateStaffOrUser(AuthRequest request, String clientIp, String rateLimitPrefix) {
        String email = request.getEmail() == null ? null : request.getEmail().trim().toLowerCase();
        rateLimitService.checkLimit(
                rateLimitPrefix + ":ip:" + (clientIp == null ? "unknown" : clientIp),
                20,
                Duration.ofMinutes(1),
                "Too many login attempts. Please wait a minute and try again.");
        if (email != null && !email.isBlank()) {
            rateLimitService.checkLimit(
                    rateLimitPrefix + ":email:" + email,
                    10,
                    Duration.ofMinutes(1),
                    "Too many login attempts for this email. Please wait a minute and try again.");
        }

        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(email, request.getPassword()));

        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (!Boolean.TRUE.equals(user.getEnabled())) {
            throw new UnauthorizedException("Account has been disabled");
        }
        return user;
    }

    /**
     * Passwordless Blinkit-style customer OTP send endpoint.
     */
    public SendOtpResponse sendCustomerOtp(String rawMobile, String clientIp) {
        String mobile = MobileNumberUtil.normalizeIndianMobile(rawMobile);
        rateLimitService.checkLimit(
                "auth-otp:ip:" + (clientIp == null ? "unknown" : clientIp),
                20,
                Duration.ofMinutes(1),
                "Too many OTP requests. Please wait a minute and try again.");
        rateLimitService.checkLimit(
                "auth-otp:mobile:" + mobile,
                10,
                Duration.ofMinutes(1),
                "Too many attempts for this mobile number. Please wait a minute and try again.");

        userRepository.findByPhone(mobile).ifPresent(existing -> {
            if (existing.getRole() != Role.CUSTOMER) {
                throw new UnauthorizedException("Staff accounts must sign in using the staff portal.");
            }
            if (!Boolean.TRUE.equals(existing.getEnabled())) {
                throw new UnauthorizedException("This account has been deactivated. Please contact the admin.");
            }
        });

        otpService.sendOtp(mobile, OtpVerification.PURPOSE_LOGIN, clientIp);
        return new SendOtpResponse(
                mobile,
                OtpService.OTP_EXPIRY_MINUTES * 60,
                OtpService.RESEND_COOLDOWN_SECONDS,
                "OTP sent to +91 " + mobile);
    }

    /**
     * Verifies the 4-digit OTP and automatically logs in an existing customer
     * or creates a new passwordless CUSTOMER account.
     */
    public AuthResponse verifyCustomerOtp(String rawMobile, String otp) {
        String mobile = MobileNumberUtil.normalizeIndianMobile(rawMobile);
        otpService.verifyOtp(mobile, OtpVerification.PURPOSE_LOGIN, otp);

        User user = userRepository.findByPhone(mobile).orElse(null);
        if (user != null) {
            if (user.getRole() != Role.CUSTOMER) {
                throw new UnauthorizedException("Staff accounts must sign in using the staff portal.");
            }
            if (!Boolean.TRUE.equals(user.getEnabled())) {
                throw new UnauthorizedException("This account has been deactivated. Please contact the admin.");
            }
            user.setMobileVerified(true);
            user.setLastLoginAt(LocalDateTime.now());
            user = userRepository.save(user);
        } else {
            user = new User();
            user.setPhone(mobile);
            user.setPassword(null);
            user.setRole(Role.CUSTOMER);
            user.setEnabled(true);
            user.setMobileVerified(true);
            user.setTokenVersion(1);
            user.setLastLoginAt(LocalDateTime.now());
            user = userRepository.save(user);

            Cart cart = new Cart();
            cart.setUser(user);
            cartRepository.save(cart);
        }

        String token = jwtUtil.generateToken(
                user.getId(),
                principalFor(user),
                user.getRole().name(),
                currentTokenVersion(user));
        return toAuthResponse(user, token);
    }

    public SendOtpResponse resendCustomerOtp(String rawMobile, String purpose, String clientIp) {
        String mobile = MobileNumberUtil.normalizeIndianMobile(rawMobile);
        String resolvedPurpose = (purpose == null || purpose.isBlank())
                ? OtpVerification.PURPOSE_LOGIN
                : purpose.trim().toUpperCase();
        if (!OtpVerification.PURPOSE_LOGIN.equals(resolvedPurpose)
                && !OtpVerification.PURPOSE_MOBILE_CHANGE.equals(resolvedPurpose)) {
            throw new BadRequestException("Invalid OTP purpose.");
        }
        if (OtpVerification.PURPOSE_LOGIN.equals(resolvedPurpose)) {
            userRepository.findByPhone(mobile).ifPresent(existing -> {
                if (existing.getRole() != Role.CUSTOMER) {
                    throw new UnauthorizedException("Staff accounts must sign in using the staff portal.");
                }
            });
        }
        otpService.sendOtp(mobile, resolvedPurpose, clientIp);
        return new SendOtpResponse(
                mobile,
                OtpService.OTP_EXPIRY_MINUTES * 60,
                OtpService.RESEND_COOLDOWN_SECONDS,
                "OTP resent to +91 " + mobile);
    }

    public SendOtpResponse sendMobileChangeOtp(String newMobileRaw, String clientIp) {
        User currentUser = getCurrentUser();
        String newMobile = MobileNumberUtil.normalizeIndianMobile(newMobileRaw);
        if (newMobile.equals(currentUser.getPhone())) {
            throw new BadRequestException("This is already your registered mobile number.");
        }
        userRepository.findByPhone(newMobile).ifPresent(other -> {
            throw new DuplicateResourceException("This mobile number is already registered to another account.");
        });
        otpService.sendOtp(newMobile, OtpVerification.PURPOSE_MOBILE_CHANGE, clientIp);
        return new SendOtpResponse(
                newMobile,
                OtpService.OTP_EXPIRY_MINUTES * 60,
                OtpService.RESEND_COOLDOWN_SECONDS,
                "OTP sent to +91 " + newMobile);
    }

    public UserDTO verifyMobileChangeOtp(String newMobileRaw, String otp) {
        User currentUser = getCurrentUser();
        String newMobile = MobileNumberUtil.normalizeIndianMobile(newMobileRaw);
        final Long currentUserId = currentUser.getId();
        userRepository.findByPhone(newMobile)
                .filter(other -> !other.getId().equals(currentUserId))
                .ifPresent(other -> {
                    throw new DuplicateResourceException("This mobile number is already registered to another account.");
                });
        otpService.verifyOtp(newMobile, OtpVerification.PURPOSE_MOBILE_CHANGE, otp);
        currentUser.setPhone(newMobile);
        currentUser.setMobileVerified(true);
        currentUser = userRepository.save(currentUser);
        return toDTO(currentUser);
    }

    public User getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new UnauthorizedException("Authentication required");
        }
        String principal = authentication.getName();
        return userRepository.findByEmailIgnoreCase(principal)
                .or(() -> userRepository.findByPhone(principal))
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    public List<UserDTO> getAllCustomers() {
        return userRepository.findByRole(Role.CUSTOMER).stream()
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    public UserDTO getProfile() {
        return toDTO(getCurrentUser());
    }
    public UserDTO updateProfile(String name, String email, String phone, String profileImage) {
        User user = getCurrentUser();
        final Long currentUserId = user.getId();
        if (name != null) {
            String trimmedName = name.trim();
            if (!trimmedName.isEmpty() && trimmedName.length() < 2) {
                throw new BadRequestException("Full name must be at least 2 characters.");
            }
            user.setName(trimmedName.isEmpty() ? null : trimmedName);
        }
        if (email != null) {
            String trimmedEmail = email.trim().toLowerCase();
            if (trimmedEmail.isEmpty()) {
                user.setEmail(null);
            } else {
                if (!EMAIL_PATTERN.matcher(trimmedEmail).matches()) {
                    throw new BadRequestException("Please enter a valid email address.");
                }
                userRepository.findByEmailIgnoreCase(trimmedEmail)
                        .filter(other -> !other.getId().equals(currentUserId))
                        .ifPresent(other -> {
                            throw new DuplicateResourceException("Email address is already in use.");
                        });
                user.setEmail(trimmedEmail);
            }
        }
        if (phone != null && !phone.isBlank()) {
            String normalizedPhone = MobileNumberUtil.normalizeIndianMobile(phone);
            if (!normalizedPhone.equals(user.getPhone())) {
                throw new BadRequestException("Mobile number cannot be changed without OTP verification.");
            }
        }
        if (profileImage != null) {
            user.setProfileImage(profileImage.isBlank() ? null : profileImage.trim());
        }
        user = userRepository.save(user);
        return toDTO(user);
    }

    public UserDTO updateProfilePhoto(String profileImageUrl) {
        User user = getCurrentUser();
        user.setProfileImage(profileImageUrl);
        user = userRepository.save(user);
        return toDTO(user);
    }

    public UserDTO removeProfilePhoto() {
        User user = getCurrentUser();
        user.setProfileImage(null);
        user = userRepository.save(user);
        return toDTO(user);
    }
    public void changePassword(String currentPassword, String newPassword) {
        User user = getCurrentUser();
        if (!passwordEncoder.matches(currentPassword, user.getPassword())) {
            throw new UnauthorizedException("Current password is incorrect");
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);
    }
    public void forgotPassword(String email) {
        if (email == null || email.isBlank()) {
            throw new BadRequestException("Email is required");
        }
        String normalized = email.trim().toLowerCase();
        userRepository.findByEmail(normalized)
                .filter(User::getEnabled)
                .ifPresent(user -> {
                    passwordResetTokenRepository.deleteByUserId(user.getId());
                    String rawToken = generateResetToken();
                    PasswordResetToken reset = new PasswordResetToken();
                    reset.setTokenHash(sha256(rawToken));
                    reset.setUser(user);
                    reset.setExpiresAt(LocalDateTime.now().plusMinutes(RESET_TOKEN_VALIDITY_MINUTES));
                    passwordResetTokenRepository.save(reset);
                    log.info("PASSWORD RESET LINK (dev mode - email delivery not configured): {}/reset-password.html?token={}",
                            baseUrl, rawToken);
                });
    }
    public void resetPassword(String token, String newPassword) {
        if (token == null || token.isBlank()) {
            throw new BadRequestException("Invalid or expired reset link");
        }
        PasswordResetToken reset = passwordResetTokenRepository.findByTokenHash(sha256(token.trim()))
                .orElseThrow(() -> new BadRequestException("Invalid or expired reset link"));

        if (reset.isUsed()) {
            throw new BadRequestException("This reset link has already been used");
        }
        if (reset.getExpiresAt() == null || reset.getExpiresAt().isBefore(LocalDateTime.now())) {
            passwordResetTokenRepository.delete(reset);
            throw new BadRequestException("This reset link has expired");
        }

        User user = reset.getUser();
        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        reset.setUsed(true);
        passwordResetTokenRepository.save(reset);
    }

    private String generateResetToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }

    private String principalFor(User user) {
        return (user.getEmail() != null && !user.getEmail().isBlank())
                ? user.getEmail()
                : user.getPhone();
    }

    private int currentTokenVersion(User user) {
        return user.getTokenVersion() == null ? 1 : user.getTokenVersion();
    }

    private AuthResponse toAuthResponse(User user, String token) {
        return new AuthResponse(
                token,
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getPhone(),
                user.getProfileImage(),
                user.getRole().name(),
                Boolean.TRUE.equals(user.getMobileVerified()));
    }

    public UserDTO toDTO(User user) {
        UserDTO dto = new UserDTO();
        dto.setId(user.getId());
        dto.setName(user.getName());
        dto.setEmail(user.getEmail());
        dto.setPhone(user.getPhone());
        dto.setMobileNumber(user.getPhone());
        dto.setProfileImage(user.getProfileImage());
        dto.setRole(user.getRole().name());
        dto.setEnabled(user.getEnabled());
        dto.setMobileVerified(Boolean.TRUE.equals(user.getMobileVerified()));
        dto.setCreatedAt(user.getCreatedAt());
        dto.setUpdatedAt(user.getUpdatedAt());
        dto.setLastLoginAt(user.getLastLoginAt());
        List<DeliveryAddressDTO> addresses = deliveryAddressRepository
                .findByUserIdOrderByIsDefaultDescCreatedAtDesc(user.getId())
                .stream()
                .map(this::toAddressDTO)
                .collect(Collectors.toList());
        dto.setAddresses(addresses);
        return dto;
    }

    private DeliveryAddressDTO toAddressDTO(DeliveryAddress address) {
        DeliveryAddressDTO dto = new DeliveryAddressDTO();
        dto.setId(address.getId());
        dto.setLabel(address.getLabel());
        dto.setAddressType(address.getAddressType() != null ? address.getAddressType() : address.getLabel());
        dto.setDoorNumber(address.getDoorNumber());
        dto.setTowerFloor(address.getTowerFloor());
        dto.setStreet(address.getStreet());
        dto.setArea(address.getArea());
        dto.setLandmark(address.getLandmark());
        dto.setCity(address.getCity());
        dto.setState(address.getState());
        dto.setPincode(address.getPincode());
        dto.setReceiverName(address.getReceiverName());
        dto.setReceiverPhone(address.getReceiverPhone());
        dto.setContactType(address.getContactType());
        dto.setLatitude(address.getLatitude());
        dto.setLongitude(address.getLongitude());
        dto.setIsDefault(address.getIsDefault());
        return dto;
    }
}

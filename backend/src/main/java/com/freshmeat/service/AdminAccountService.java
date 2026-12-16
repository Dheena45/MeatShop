package com.freshmeat.service;

import com.freshmeat.dto.AdminAccountDTO;
import com.freshmeat.dto.AdminLoginHistoryDTO;
import com.freshmeat.entity.AdminLoginHistory;
import com.freshmeat.entity.OtpVerification;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.DuplicateResourceException;
import com.freshmeat.exception.ForbiddenException;
import com.freshmeat.exception.ResourceNotFoundException;
import com.freshmeat.exception.TooManyRequestsException;
import com.freshmeat.repository.AdminLoginHistoryRepository;
import com.freshmeat.repository.OtpVerificationRepository;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.util.PasswordStrengthValidator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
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

/**
 * Manages the single administrator account settings, credential updates,
 * OTP email verification, session revocation, and login history.
 */
@Slf4j
@Service
public class AdminAccountService {

    public static final String PURPOSE_ADMIN_EMAIL_CHANGE = "ADMIN_EMAIL_CHANGE";
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int OTP_EXPIRY_MINUTES = 5;
    private static final int RESEND_COOLDOWN_SECONDS = 30;
    private static final int MAX_VERIFY_ATTEMPTS = 5;

    private final UserRepository userRepository;
    private final OtpVerificationRepository otpRepository;
    private final AdminLoginHistoryRepository loginHistoryRepository;
    private final PasswordEncoder passwordEncoder;
    private final RateLimitService rateLimitService;
    private final EmailNotificationService emailNotificationService;

    public AdminAccountService(
            UserRepository userRepository,
            OtpVerificationRepository otpRepository,
            AdminLoginHistoryRepository loginHistoryRepository,
            PasswordEncoder passwordEncoder,
            RateLimitService rateLimitService,
            EmailNotificationService emailNotificationService) {
        this.userRepository = userRepository;
        this.otpRepository = otpRepository;
        this.loginHistoryRepository = loginHistoryRepository;
        this.passwordEncoder = passwordEncoder;
        this.rateLimitService = rateLimitService;
        this.emailNotificationService = emailNotificationService;
    }

    public User getCurrentAdminOrThrow() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getPrincipal())) {
            throw new ForbiddenException("Administrator authentication required.");
        }
        String principal = auth.getName();
        User admin = userRepository.findByEmailIgnoreCase(principal)
                .orElseThrow(() -> new ResourceNotFoundException("Administrator account not found."));
        if (admin.getRole() != Role.ADMIN) {
            throw new ForbiddenException("Access denied. Administrator account required.");
        }
        long adminCount = userRepository.countByRole(Role.ADMIN);
        if (adminCount > 1) {
            log.error("CONFLICT: Multiple ADMIN accounts ({}) detected in 'users' collection.", adminCount);
        }
        return admin;
    }

    public AdminAccountDTO getAccountDetails() {
        return toAccountDTO(getCurrentAdminOrThrow());
    }

    public AdminAccountDTO updateAdminName(String rawName) {
        User admin = getCurrentAdminOrThrow();
        String name = rawName == null ? "" : rawName.trim();
        if (name.length() < 2 || name.length() > 100) {
            throw new BadRequestException("Admin name must be between 2 and 100 characters.");
        }
        admin.setName(name);
        User saved = userRepository.save(admin);
        return toAccountDTO(saved);
    }

    public void initiateEmailChange(String currentPassword, String rawNewEmail, String clientIp) {
        User admin = getCurrentAdminOrThrow();
        verifyCurrentPassword(admin, currentPassword);

        String newEmail = rawNewEmail == null ? "" : rawNewEmail.trim().toLowerCase();
        if (!EMAIL_PATTERN.matcher(newEmail).matches() || newEmail.length() > 150) {
            throw new BadRequestException("Please enter a valid email address.");
        }
        if (newEmail.equalsIgnoreCase(admin.getEmail())) {
            throw new BadRequestException("New email must be different from your current email.");
        }
        userRepository.findByEmailIgnoreCase(newEmail).ifPresent(other -> {
            if (!other.getId().equals(admin.getId())) {
                throw new DuplicateResourceException("This email address is already registered to another account.");
            }
        });

        String ip = (clientIp == null || clientIp.isBlank()) ? "unknown" : clientIp;
        rateLimitService.checkLimit(
                "admin-email-otp:ip:" + ip,
                10,
                Duration.ofMinutes(15),
                "Too many email verification requests. Please wait a few minutes and try again.");

        otpRepository.findTopByMobileNumberAndPurposeOrderByCreatedAtDesc(newEmail, PURPOSE_ADMIN_EMAIL_CHANGE)
                .ifPresent(existing -> {
                    if (!existing.isUsed()
                            && existing.getResendAvailableAt() != null
                            && existing.getResendAvailableAt().isAfter(LocalDateTime.now())) {
                        long secs = Duration.between(LocalDateTime.now(), existing.getResendAvailableAt()).toSeconds() + 1;
                        throw new TooManyRequestsException("Please wait " + secs + " seconds before requesting another OTP.");
                    }
                });

        String otp = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        emailNotificationService.sendEmailChangeOtp(newEmail, admin.getName(), otp);

        otpRepository.deleteByMobileNumberAndPurpose(newEmail, PURPOSE_ADMIN_EMAIL_CHANGE);

        OtpVerification record = new OtpVerification();
        record.setMobileNumber(newEmail);
        record.setPurpose(PURPOSE_ADMIN_EMAIL_CHANGE);
        record.setOtpHash(sha256(newEmail + ":" + PURPOSE_ADMIN_EMAIL_CHANGE + ":" + otp));
        LocalDateTime now = LocalDateTime.now();
        record.setExpiresAt(now.plusMinutes(OTP_EXPIRY_MINUTES));
        record.setResendAvailableAt(now.plusSeconds(RESEND_COOLDOWN_SECONDS));
        record.setAttempts(0);
        record.setMaxAttempts(MAX_VERIFY_ATTEMPTS);
        record.setUsed(false);
        otpRepository.save(record);
    }

    public AdminAccountDTO verifyEmailChange(String rawNewEmail, String rawOtp) {
        User admin = getCurrentAdminOrThrow();
        String newEmail = rawNewEmail == null ? "" : rawNewEmail.trim().toLowerCase();
        if (!EMAIL_PATTERN.matcher(newEmail).matches()) {
            throw new BadRequestException("Please enter a valid email address.");
        }
        if (rawOtp == null || !rawOtp.trim().matches("^[0-9]{6}$")) {
            throw new BadRequestException("Please enter a valid 6-digit verification OTP.");
        }

        OtpVerification record = otpRepository
                .findTopByMobileNumberAndPurposeOrderByCreatedAtDesc(newEmail, PURPOSE_ADMIN_EMAIL_CHANGE)
                .orElseThrow(() -> new BadRequestException("No active verification OTP found. Please request a new OTP."));

        if (record.isUsed()) {
            throw new BadRequestException("This OTP has already been used. Please request a new OTP.");
        }
        if (record.getExpiresAt() == null || record.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BadRequestException("Verification OTP has expired. Please request a new OTP.");
        }
        if (record.getAttempts() >= record.getMaxAttempts()) {
            throw new TooManyRequestsException("Too many incorrect OTP attempts. Please request a new OTP.");
        }

        String expectedHash = sha256(newEmail + ":" + PURPOSE_ADMIN_EMAIL_CHANGE + ":" + rawOtp.trim());
        if (!MessageDigest.isEqual(
                expectedHash.getBytes(StandardCharsets.UTF_8),
                record.getOtpHash().getBytes(StandardCharsets.UTF_8))) {
            record.setAttempts(record.getAttempts() + 1);
            otpRepository.save(record);
            throw new BadRequestException("Invalid verification OTP.");
        }

        userRepository.findByEmailIgnoreCase(newEmail).ifPresent(other -> {
            if (!other.getId().equals(admin.getId())) {
                throw new DuplicateResourceException("This email address is already registered to another account.");
            }
        });

        record.setUsed(true);
        otpRepository.save(record);

        String oldEmail = admin.getEmail();
        admin.setEmail(newEmail);
        admin.setTokenVersion(nextTokenVersion(admin));
        User saved = userRepository.save(admin);

        emailNotificationService.sendEmailChangeNoticeToOldEmailAsync(oldEmail, saved.getName(), newEmail);
        log.info("Updated existing ADMIN account email (id={}, newEmail={}). Existing sessions revoked.", saved.getId(), newEmail);
        return toAccountDTO(saved);
    }

    public void changePassword(String currentPassword, String newPassword, String confirmPassword) {
        User admin = getCurrentAdminOrThrow();
        verifyCurrentPassword(admin, currentPassword);

        if (newPassword == null || confirmPassword == null || !newPassword.equals(confirmPassword)) {
            throw new BadRequestException("New password and confirm password do not match.");
        }
        PasswordStrengthValidator.validate(newPassword);
        if (passwordEncoder.matches(newPassword, admin.getPassword())) {
            throw new BadRequestException("New password must be different from your current password.");
        }

        admin.setPassword(passwordEncoder.encode(newPassword));
        admin.setTokenVersion(nextTokenVersion(admin));
        User saved = userRepository.save(admin);

        emailNotificationService.sendPasswordChangedNoticeAsync(saved.getEmail(), saved.getName());
        log.info("Changed password for existing ADMIN account (id={}). Existing sessions revoked.", saved.getId());
    }

    public void logoutAllDevices() {
        User admin = getCurrentAdminOrThrow();
        admin.setTokenVersion(nextTokenVersion(admin));
        userRepository.save(admin);
        log.info("Revoked all active sessions for ADMIN account (id={}).", admin.getId());
    }

    public List<AdminLoginHistoryDTO> getLoginHistory() {
        User admin = getCurrentAdminOrThrow();
        List<AdminLoginHistory> rows = loginHistoryRepository.findTop50ByAdminIdOrderByLoginTimestampDesc(admin.getId());
        if (rows.isEmpty()) {
            rows = loginHistoryRepository.findTop50ByOrderByLoginTimestampDesc();
        }
        return rows.stream().map(this::toHistoryDTO).toList();
    }

    private void verifyCurrentPassword(User admin, String currentPassword) {
        if (currentPassword == null || currentPassword.isBlank()
                || admin.getPassword() == null
                || !passwordEncoder.matches(currentPassword, admin.getPassword())) {
            throw new BadRequestException("Current password is incorrect.");
        }
    }

    private int nextTokenVersion(User admin) {
        return (admin.getTokenVersion() == null ? 1 : admin.getTokenVersion()) + 1;
    }

    private AdminAccountDTO toAccountDTO(User admin) {
        return new AdminAccountDTO(
                admin.getId(),
                admin.getName(),
                admin.getEmail(),
                admin.getPhone(),
                admin.getRole() != null ? admin.getRole().name() : Role.ADMIN.name(),
                admin.getLastLoginAt(),
                admin.getCreatedAt(),
                emailNotificationService.isSmtpConfigured());
    }

    private AdminLoginHistoryDTO toHistoryDTO(AdminLoginHistory h) {
        return new AdminLoginHistoryDTO(
                h.getId(),
                h.getAdminId(),
                h.getAdminEmail(),
                h.getLoginTimestamp(),
                h.getIpAddress(),
                h.getDevice(),
                h.getBrowser(),
                h.getLoginStatus(),
                h.getEmailNotificationStatus(),
                h.getEmailAttempts(),
                h.getEmailError());
    }

    private String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}

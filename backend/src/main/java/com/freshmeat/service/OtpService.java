package com.freshmeat.service;

import com.freshmeat.entity.OtpVerification;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.TooManyRequestsException;
import com.freshmeat.repository.OtpVerificationRepository;
import com.freshmeat.util.MobileNumberUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Optional;

@Service
public class OtpService {

    public static final int OTP_EXPIRY_MINUTES = 5;
    public static final int RESEND_COOLDOWN_SECONDS = 30;
    public static final int MAX_VERIFY_ATTEMPTS = 5;

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    @Autowired
    private OtpVerificationRepository otpRepository;

    @Autowired
    private SmsProvider smsProvider;

    @Autowired
    private RateLimitService rateLimitService;

    public void sendOtp(String normalizedMobile, String purpose, String clientIp) {
        rateLimitService.checkLimit(
                "otp-send:ip:" + (clientIp == null ? "unknown" : clientIp),
                10,
                Duration.ofMinutes(15),
                "Too many OTP requests from your network. Please wait a few minutes and try again.");

        rateLimitService.checkLimit(
                "otp-send:mobile:" + normalizedMobile + ":" + purpose,
                5,
                Duration.ofMinutes(15),
                "Too many OTP requests for this mobile number. Please try again later.");

        Optional<OtpVerification> existingOpt = otpRepository
                .findTopByMobileNumberAndPurposeOrderByCreatedAtDesc(normalizedMobile, purpose);
        if (existingOpt.isPresent()) {
            OtpVerification existing = existingOpt.get();
            if (!existing.isUsed()
                    && existing.getResendAvailableAt() != null
                    && existing.getResendAvailableAt().isAfter(LocalDateTime.now())) {
                long secondsLeft = Duration.between(LocalDateTime.now(), existing.getResendAvailableAt()).toSeconds() + 1;
                throw new TooManyRequestsException("Please wait " + secondsLeft + " seconds before requesting a new OTP.");
            }
        }

        String otp = String.format("%04d", SECURE_RANDOM.nextInt(10_000));

        // Send SMS before persisting or clean up if SMS fails so user isn't locked out by cooldown
        smsProvider.sendOtp(MobileNumberUtil.toE164India(normalizedMobile), otp, purpose);

        // Invalidate any previous OTPs for this mobile number and purpose
        otpRepository.deleteByMobileNumberAndPurpose(normalizedMobile, purpose);

        OtpVerification record = new OtpVerification();
        record.setMobileNumber(normalizedMobile);
        record.setPurpose(purpose);
        record.setOtpHash(sha256(normalizedMobile + ":" + purpose + ":" + otp));
        LocalDateTime now = LocalDateTime.now();
        record.setExpiresAt(now.plusMinutes(OTP_EXPIRY_MINUTES));
        record.setResendAvailableAt(now.plusSeconds(RESEND_COOLDOWN_SECONDS));
        record.setAttempts(0);
        record.setMaxAttempts(MAX_VERIFY_ATTEMPTS);
        record.setUsed(false);
        otpRepository.save(record);
    }

    public void verifyOtp(String normalizedMobile, String purpose, String rawOtp) {
        if (rawOtp == null || !rawOtp.trim().matches("^[0-9]{4}$")) {
            throw new BadRequestException("Please enter a valid 4-digit OTP.");
        }

        OtpVerification record = otpRepository
                .findTopByMobileNumberAndPurposeOrderByCreatedAtDesc(normalizedMobile, purpose)
                .orElseThrow(() -> new BadRequestException("No active OTP found. Please request a new OTP."));

        if (record.isUsed()) {
            throw new BadRequestException("This OTP has already been used. Please request a new one.");
        }

        if (record.getExpiresAt() == null || record.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BadRequestException("OTP has expired. Please request a new OTP.");
        }

        if (record.getAttempts() >= record.getMaxAttempts()) {
            throw new TooManyRequestsException("Too many incorrect OTP attempts. Please request a new OTP.");
        }

        String expectedHash = sha256(normalizedMobile + ":" + purpose + ":" + rawOtp.trim());
        if (!MessageDigest.isEqual(
                expectedHash.getBytes(StandardCharsets.UTF_8),
                record.getOtpHash().getBytes(StandardCharsets.UTF_8))) {
            record.setAttempts(record.getAttempts() + 1);
            otpRepository.save(record);
            int remaining = Math.max(0, record.getMaxAttempts() - record.getAttempts());
            if (remaining == 0) {
                throw new TooManyRequestsException("Too many incorrect OTP attempts. Please request a new OTP.");
            }
            throw new BadRequestException("Invalid OTP. " + remaining + " attempt(s) remaining.");
        }

        record.setUsed(true);
        otpRepository.save(record);
    }

    private String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not available", e);
        }
    }
}

package com.freshmeat.service;

import com.freshmeat.entity.AdminLoginHistory;
import com.freshmeat.entity.User;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.repository.AdminLoginHistoryRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Sends security-related emails for administrator logins and credential changes.
 * Never logs or includes passwords, JWT tokens, or SMTP credentials.
 */
@Slf4j
@Service
public class EmailNotificationService {

    public static final String LOGIN_ALERT_SUBJECT = "FreshMeat Security Alert - New Admin Login";
    private static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private static final DateTimeFormatter TIME_IST_FMT = DateTimeFormatter.ofPattern("hh:mm:ss a 'IST'");
    private static final int MAX_RETRY_ATTEMPTS = 3;
    private static final long RETRY_BACKOFF_MS = 1500L;

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final AdminLoginHistoryRepository loginHistoryRepository;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${app.mail.from:}")
    private String mailFrom;

    @Value("${app.otp.dev-mode:false}")
    private boolean otpDevMode;

    public EmailNotificationService(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            AdminLoginHistoryRepository loginHistoryRepository) {
        this.mailSenderProvider = mailSenderProvider;
        this.loginHistoryRepository = loginHistoryRepository;
    }

    public boolean isSmtpConfigured() {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        return sender != null && mailUsername != null && !mailUsername.isBlank();
    }

    @Async("mailTaskExecutor")
    public void sendAdminLoginAlertAsync(User admin, AdminLoginHistory history) {
        if (admin == null || admin.getEmail() == null || admin.getEmail().isBlank() || history == null) {
            return;
        }
        ZonedDateTime loginIst = (history.getLoginTimestamp() != null
                ? history.getLoginTimestamp().atZone(ZoneId.systemDefault())
                : ZonedDateTime.now()).withZoneSameInstant(IST_ZONE);

        String body = buildLoginAlertBody(admin, history, loginIst);
        sendWithBoundedRetry(admin.getEmail(), LOGIN_ALERT_SUBJECT, body, history);
    }

    public void sendEmailChangeOtp(String newEmail, String adminName, String otp) {
        String subject = "FreshMeat Admin Email Verification OTP";
        String body = "Hello " + safeName(adminName) + ",\n\n"
                + "A request was made to change your FreshMeat Admin account email to this address.\n"
                + "Your verification OTP is: " + otp + "\n\n"
                + "This OTP is valid for 5 minutes. Do not share this code with anyone.\n"
                + "If you did not request this change, ignore this email and change your admin password immediately.\n\n"
                + "- FreshMeat Security";

        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (!isSmtpConfigured() || sender == null) {
            if (otpDevMode) {
                log.info("SMTP not configured (dev mode): generated admin email change OTP for {}", newEmail);
                return;
            }
            throw new BadRequestException(
                    "SMTP email service is not configured. Set SPRING_MAIL_USERNAME and SPRING_MAIL_PASSWORD to verify email changes.");
        }

        try {
            sendSimpleMail(sender, newEmail, subject, body);
        } catch (Exception ex) {
            log.warn("Failed to send admin email-change OTP to {}: {}", newEmail, sanitizeError(ex));
            throw new BadRequestException("Could not send verification OTP email. Please check SMTP configuration.");
        }
    }

    @Async("mailTaskExecutor")
    public void sendEmailChangeNoticeToOldEmailAsync(String oldEmail, String adminName, String newEmail) {
        if (oldEmail == null || oldEmail.isBlank()) {
            return;
        }
        String timeIst = ZonedDateTime.now(IST_ZONE).format(DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm:ss a 'IST'"));
        String subject = "FreshMeat Security Alert - Admin Email Changed";
        String body = "Hello " + safeName(adminName) + ",\n\n"
                + "Your FreshMeat Admin account email address was changed on " + timeIst + ".\n"
                + "New registered email: " + newEmail + "\n\n"
                + "SECURITY WARNING: If you did not authorize this change, your account may be compromised. "
                + "Please secure your account and server immediately.\n\n"
                + "- FreshMeat Security";
        sendBestEffort(oldEmail, subject, body);
    }

    @Async("mailTaskExecutor")
    public void sendPasswordChangedNoticeAsync(String email, String adminName) {
        if (email == null || email.isBlank()) {
            return;
        }
        String timeIst = ZonedDateTime.now(IST_ZONE).format(DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm:ss a 'IST'"));
        String subject = "FreshMeat Security Alert - Admin Password Changed";
        String body = "Hello " + safeName(adminName) + ",\n\n"
                + "Your FreshMeat Admin account password was changed on " + timeIst + ".\n"
                + "All existing admin sessions and tokens have been revoked.\n\n"
                + "SECURITY WARNING: If you did not make this change, secure your account immediately.\n\n"
                + "- FreshMeat Security";
        sendBestEffort(email, subject, body);
    }

    private void sendWithBoundedRetry(String to, String subject, String body, AdminLoginHistory history) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (!isSmtpConfigured() || sender == null) {
            history.setEmailNotificationStatus(AdminLoginHistory.EMAIL_FAILED);
            history.setEmailAttempts(0);
            history.setEmailError("SMTP credentials are not configured.");
            saveHistoryQuietly(history);
            log.warn("Admin login alert email skipped/failed for historyId={}: SMTP not configured.", history.getId());
            return;
        }

        Exception lastError = null;
        for (int attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
            try {
                sendSimpleMail(sender, to, subject, body);
                history.setEmailNotificationStatus(AdminLoginHistory.EMAIL_SENT);
                history.setEmailAttempts(attempt);
                history.setEmailError(null);
                saveHistoryQuietly(history);
                return;
            } catch (Exception ex) {
                lastError = ex;
                log.warn("Admin login alert email attempt {}/{} failed for historyId={}: {}",
                        attempt, MAX_RETRY_ATTEMPTS, history.getId(), sanitizeError(ex));
                if (attempt < MAX_RETRY_ATTEMPTS) {
                    try {
                        Thread.sleep(RETRY_BACKOFF_MS * attempt);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            }
        }

        history.setEmailNotificationStatus(AdminLoginHistory.EMAIL_FAILED);
        history.setEmailAttempts(MAX_RETRY_ATTEMPTS);
        history.setEmailError(sanitizeError(lastError));
        saveHistoryQuietly(history);
    }

    private void sendBestEffort(String to, String subject, String body) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (!isSmtpConfigured() || sender == null) {
            log.warn("Security notification email to {} not sent: SMTP not configured.", to);
            return;
        }
        for (int attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
            try {
                sendSimpleMail(sender, to, subject, body);
                return;
            } catch (Exception ex) {
                log.warn("Security notification email attempt {}/{} failed for {}: {}",
                        attempt, MAX_RETRY_ATTEMPTS, to, sanitizeError(ex));
                if (attempt < MAX_RETRY_ATTEMPTS) {
                    try {
                        Thread.sleep(RETRY_BACKOFF_MS * attempt);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                }
            }
        }
    }

    private void sendSimpleMail(JavaMailSender sender, String to, String subject, String body) {
        SimpleMailMessage message = new SimpleMailMessage();
        String fromAddr = (mailFrom != null && !mailFrom.isBlank()) ? mailFrom : mailUsername;
        if (fromAddr != null && !fromAddr.isBlank()) {
            message.setFrom(fromAddr);
        }
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        sender.send(message);
    }

    private String buildLoginAlertBody(User admin, AdminLoginHistory history, ZonedDateTime loginIst) {
        return "Hello " + safeName(admin.getName()) + ",\n\n"
                + "A new login to your FreshMeat Admin account was detected.\n\n"
                + "Login Details:\n"
                + "- Admin Name: " + safeName(admin.getName()) + "\n"
                + "- Login Date: " + loginIst.format(DATE_FMT) + "\n"
                + "- Login Time (IST): " + loginIst.format(TIME_IST_FMT) + "\n"
                + "- IP Address: " + safeValue(history.getIpAddress(), "Unknown") + "\n"
                + "- Device: " + safeValue(history.getDevice(), "Unknown Device") + "\n"
                + "- Browser: " + safeValue(history.getBrowser(), "Unknown Browser") + "\n"
                + "- Login Status: " + safeValue(history.getLoginStatus(), AdminLoginHistory.STATUS_SUCCESS) + "\n\n"
                + "SECURITY WARNING: If you do not recognize this login, change your admin password "
                + "immediately from Admin Dashboard > Account Settings and use 'Logout All Devices'.\n\n"
                + "- FreshMeat Security";
    }

    private void saveHistoryQuietly(AdminLoginHistory history) {
        try {
            loginHistoryRepository.save(history);
        } catch (Exception ex) {
            log.warn("Could not update admin_login_history status for id={}: {}", history.getId(), ex.getMessage());
        }
    }

    private String safeName(String name) {
        return (name == null || name.isBlank()) ? "Administrator" : name.trim();
    }

    private String safeValue(String val, String fallback) {
        return (val == null || val.isBlank()) ? fallback : val;
    }

    private String sanitizeError(Exception ex) {
        if (ex == null || ex.getMessage() == null) {
            return "Mail delivery failed";
        }
        String msg = ex.getMessage().replaceAll("[\\r\\n]+", " ").trim();
        return msg.length() > 200 ? msg.substring(0, 200) : msg;
    }
}

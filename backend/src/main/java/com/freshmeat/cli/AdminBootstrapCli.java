package com.freshmeat.cli;

import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.DuplicateResourceException;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.util.MobileNumberUtil;
import com.freshmeat.util.PasswordStrengthValidator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.io.Console;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

/**
 * Explicitly invoked command-line utility for creating the initial ADMIN user.
 * Runs only when the {@code admin-cli} Spring profile is active.
 */
@Slf4j
@Component
@Profile("admin-cli")
public class AdminBootstrapCli implements CommandLineRunner {

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final ReentrantLock ADMIN_CREATE_LOCK = new ReentrantLock();

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Autowired
    public AdminBootstrapCli(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        List<User> existingAdmins = userRepository.findByRole(Role.ADMIN);
        if (existingAdmins.size() > 1) {
            System.err.println("CONFLICT: Multiple ADMIN accounts (" + existingAdmins.size()
                    + ") detected in MongoDB 'users' collection. No records were deleted.");
            return;
        }
        if (existingAdmins.size() == 1) {
            User existing = existingAdmins.get(0);
            System.out.println("An ADMIN account already exists (ID: " + existing.getId()
                    + ", Email: " + existing.getEmail() + "). Reusing existing admin account; no new admin created.");
            return;
        }

        Console console = System.console();
        if (console == null) {
            System.err.println("Error: Interactive terminal console is required for hidden password input.");
            System.err.println("Run directly in PowerShell using: java -jar target\\freshmeat-1.0.0.jar --spring.profiles.active=admin-cli --spring.main.web-application-type=none");
            return;
        }

        System.out.println("=== FreshMeat Secure Admin Account Creation ===");
        String name = console.readLine("Admin Full Name: ");
        String email = console.readLine("Admin Email: ");
        String mobile = console.readLine("Admin Mobile Number (10 digits, optional - press Enter to skip): ");

        char[] passwordChars = null;
        char[] confirmChars = null;
        try {
            passwordChars = console.readPassword("Admin Password (min 8 chars, upper/lower/digit/special, input hidden): ");
            confirmChars = console.readPassword("Confirm Admin Password (input hidden): ");

            User created = createAdminAccount(name, email, mobile, passwordChars, confirmChars);
            System.out.println("Admin account created successfully.");
            System.out.println("ID: " + created.getId() + " | Email: " + created.getEmail() + " | Role: " + created.getRole() + " | Enabled: " + created.getEnabled());
        } catch (RuntimeException ex) {
            System.err.println("Admin creation failed: " + ex.getMessage());
        } finally {
            if (passwordChars != null) {
                Arrays.fill(passwordChars, '\0');
            }
            if (confirmChars != null) {
                Arrays.fill(confirmChars, '\0');
            }
        }
    }

    public User createAdminAccount(
            String rawName,
            String rawEmail,
            String rawMobile,
            char[] passwordChars,
            char[] confirmChars) {
        ADMIN_CREATE_LOCK.lock();
        try {
            long adminCount = userRepository.countByRole(Role.ADMIN);
            if (adminCount > 1) {
                throw new DuplicateResourceException(
                        "CONFLICT: Multiple ADMIN accounts (" + adminCount + ") detected. No records were deleted.");
            }
            if (adminCount == 1) {
                throw new BadRequestException("An ADMIN account already exists.");
            }

            String name = rawName == null ? "" : rawName.trim();
            if (name.length() < 2 || name.length() > 100) {
                throw new BadRequestException("Full name must be between 2 and 100 characters.");
            }

            String email = rawEmail == null ? "" : rawEmail.trim().toLowerCase();
            if (!EMAIL_PATTERN.matcher(email).matches() || email.length() > 150) {
                throw new BadRequestException("Please enter a valid email address.");
            }

            String normalizedMobile = (rawMobile == null || rawMobile.isBlank())
                    ? null
                    : MobileNumberUtil.normalizeIndianMobile(rawMobile);

            String rawPassword = passwordChars == null ? null : new String(passwordChars);
            PasswordStrengthValidator.validate(rawPassword);
            if (confirmChars == null || !Arrays.equals(passwordChars, confirmChars)) {
                throw new BadRequestException("Passwords do not match.");
            }

            if (userRepository.existsByEmailIgnoreCase(email)) {
                throw new DuplicateResourceException("Email already registered.");
            }
            if (normalizedMobile != null && userRepository.existsByPhone(normalizedMobile)) {
                throw new DuplicateResourceException("Mobile number already registered.");
            }

            User admin = new User();
            admin.setName(name);
            admin.setEmail(email);
            admin.setPhone(normalizedMobile);
            admin.setPassword(passwordEncoder.encode(rawPassword));
            admin.setRole(Role.ADMIN);
            admin.setEnabled(true);
            admin.setMobileVerified(normalizedMobile != null);
            admin.setTokenVersion(1);

            try {
                User saved = userRepository.save(admin);
                log.info("Created initial ADMIN account via CLI for email={} (id={})", saved.getEmail(), saved.getId());
                return saved;
            } catch (DuplicateKeyException ex) {
                throw new DuplicateResourceException("An ADMIN account already exists or email/mobile is already registered.");
            }
        } finally {
            ADMIN_CREATE_LOCK.unlock();
        }
    }
}

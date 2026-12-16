package com.freshmeat.util;

import com.freshmeat.exception.BadRequestException;

import java.util.regex.Pattern;

/**
 * Normalizes and validates Indian 10-digit mobile numbers.
 */
public final class MobileNumberUtil {

    private static final Pattern INDIAN_MOBILE_PATTERN = Pattern.compile("^[6-9][0-9]{9}$");

    private MobileNumberUtil() {
    }

    /**
     * Strips whitespace, dashes, parentheses, and an optional +91 / 91 / 0 prefix,
     * then validates that the result is a 10-digit Indian mobile number starting with 6-9.
     */
    public static String normalizeIndianMobile(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BadRequestException("Mobile number is required.");
        }
        String digits = raw.replaceAll("[^0-9]", "");
        if (digits.length() == 12 && digits.startsWith("91")) {
            digits = digits.substring(2);
        } else if (digits.length() == 11 && digits.startsWith("0")) {
            digits = digits.substring(1);
        }
        if (!INDIAN_MOBILE_PATTERN.matcher(digits).matches()) {
            throw new BadRequestException("Please enter a valid 10-digit Indian mobile number.");
        }
        return digits;
    }

    public static String toE164India(String normalized10Digit) {
        return "+91" + normalized10Digit;
    }
}

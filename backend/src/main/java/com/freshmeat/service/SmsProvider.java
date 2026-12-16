package com.freshmeat.service;

public interface SmsProvider {
    /**
     * Sends an OTP SMS to the given E.164 mobile number (e.g. +919876543210).
     */
    void sendOtp(String e164MobileNumber, String otp, String purpose);

    /**
     * Returns true if a real SMS provider or explicit dev-mode console delivery is configured.
     */
    boolean isConfigured();
}

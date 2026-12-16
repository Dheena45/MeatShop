package com.freshmeat.service;

import com.freshmeat.exception.ServiceUnavailableException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

/**
 * SMS delivery provider supporting Twilio REST API.
 * When no SMS provider is configured, fails explicitly with required configuration
 * details unless {@code app.otp.dev-mode=true} is explicitly enabled for local testing.
 */
@Slf4j
@Service
public class ConfigurableSmsProvider implements SmsProvider {

    @Value("${app.sms.provider:}")
    private String provider;

    @Value("${app.sms.twilio.account-sid:}")
    private String twilioAccountSid;

    @Value("${app.sms.twilio.auth-token:}")
    private String twilioAuthToken;

    @Value("${app.sms.twilio.from-number:}")
    private String twilioFromNumber;

    @Value("${app.otp.dev-mode:false}")
    private boolean otpDevMode;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    @Override
    public boolean isConfigured() {
        return isTwilioConfigured() || otpDevMode;
    }

    private boolean isTwilioConfigured() {
        return "twilio".equalsIgnoreCase(provider != null ? provider.trim() : "")
                && twilioAccountSid != null && !twilioAccountSid.isBlank()
                && twilioAuthToken != null && !twilioAuthToken.isBlank()
                && twilioFromNumber != null && !twilioFromNumber.isBlank();
    }

    @Override
    public void sendOtp(String e164MobileNumber, String otp, String purpose) {
        if (isTwilioConfigured()) {
            sendViaTwilio(e164MobileNumber, otp, purpose);
            return;
        }

        if (otpDevMode) {
            log.info("[OTP DEV MODE] Purpose={} Mobile={} OTP={}", purpose, e164MobileNumber, otp);
            return;
        }

        throw new ServiceUnavailableException(
                "SMS OTP delivery is not configured. Please configure APP_SMS_PROVIDER=twilio with " +
                "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER (or set APP_OTP_DEV_MODE=true for local development).");
    }

    private void sendViaTwilio(String toNumber, String otp, String purpose) {
        String actionText = "FORGOT_PASSWORD".equals(purpose)
                ? "reset your FreshMeat password"
                : "verify your FreshMeat mobile number";
        String bodyText = "Your FreshMeat verification code to " + actionText + " is " + otp + ". Valid for 5 minutes.";

        String form = "To=" + encode(toNumber)
                + "&From=" + encode(twilioFromNumber.trim())
                + "&Body=" + encode(bodyText);

        String auth = Base64.getEncoder().encodeToString(
                (twilioAccountSid.trim() + ":" + twilioAuthToken.trim()).getBytes(StandardCharsets.UTF_8));

        URI uri = URI.create("https://api.twilio.com/2010-04-01/Accounts/"
                + twilioAccountSid.trim() + "/Messages.json");

        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Basic " + auth)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build();

        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.error("Twilio SMS failed with status {}: {}", response.statusCode(), response.body());
                throw new ServiceUnavailableException("Unable to send OTP SMS right now. Please try again shortly.");
            }
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("Twilio SMS request error", ex);
            throw new ServiceUnavailableException("Unable to send OTP SMS right now. Please try again shortly.");
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}

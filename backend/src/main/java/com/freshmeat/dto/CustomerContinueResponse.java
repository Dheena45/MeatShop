package com.freshmeat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class CustomerContinueResponse {
    /**
     * Either "AUTHENTICATED" (existing customer logged in) or "OTP_REQUIRED" (new customer needs OTP verification).
     */
    private String status;
    private AuthResponse auth;
    private String mobileNumber;
    private Integer expiresInSeconds;
    private Integer resendCooldownSeconds;
    private String message;

    public static CustomerContinueResponse authenticated(AuthResponse auth) {
        return new CustomerContinueResponse("AUTHENTICATED", auth, auth.getPhone(), null, null, "Login successful");
    }

    public static CustomerContinueResponse otpRequired(String mobileNumber, int expiresInSeconds, int resendCooldownSeconds) {
        return new CustomerContinueResponse(
                "OTP_REQUIRED",
                null,
                mobileNumber,
                expiresInSeconds,
                resendCooldownSeconds,
                "OTP sent to +91 " + mobileNumber
        );
    }
}

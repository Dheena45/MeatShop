package com.freshmeat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class SendOtpResponse {
    private String mobileNumber;
    private int expiresInSeconds;
    private int resendCooldownSeconds;
    private String message;
}

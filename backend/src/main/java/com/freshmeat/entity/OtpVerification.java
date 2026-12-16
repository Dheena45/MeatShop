package com.freshmeat.entity;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.AccessType;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Document(collection = "otp_verifications")
@CompoundIndex(name = "idx_otp_mobile_purpose", def = "{'mobileNumber': 1, 'purpose': 1}")
@AccessType(AccessType.Type.FIELD)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class OtpVerification {

    public static final String PURPOSE_LOGIN = "LOGIN";
    public static final String PURPOSE_MOBILE_CHANGE = "MOBILE_CHANGE";
    public static final String PURPOSE_REGISTRATION = "REGISTRATION";
    public static final String PURPOSE_FORGOT_PASSWORD = "FORGOT_PASSWORD";

    @Id
    private Long id;

    @Indexed(name = "idx_otp_mobile")
    private String mobileNumber;

    private String purpose;

    private String otpHash;

    private LocalDateTime expiresAt;

    private LocalDateTime resendAvailableAt;

    private int attempts = 0;

    private int maxAttempts = 5;

    private boolean used = false;

    private LocalDateTime createdAt;
}

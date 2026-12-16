package com.freshmeat.entity;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.AccessType;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Document(collection = "admin_login_history")
@AccessType(AccessType.Type.FIELD)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class AdminLoginHistory {

    public static final String STATUS_SUCCESS = "SUCCESS";
    public static final String STATUS_FAILED = "FAILED";

    public static final String EMAIL_PENDING = "PENDING";
    public static final String EMAIL_SENT = "SENT";
    public static final String EMAIL_FAILED = "FAILED";
    public static final String EMAIL_SKIPPED = "SKIPPED";

    @Id
    private Long id;

    @Indexed(name = "idx_admin_login_admin_id")
    private Long adminId;

    private String adminEmail;

    @Indexed(name = "idx_admin_login_timestamp")
    private LocalDateTime loginTimestamp;

    private String ipAddress;

    private String device;

    private String browser;

    private String loginStatus;

    private String emailNotificationStatus;

    private int emailAttempts = 0;

    private String emailError;

    private LocalDateTime createdAt;
}

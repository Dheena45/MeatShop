package com.freshmeat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class AdminLoginHistoryDTO {
    private Long id;
    private Long adminId;
    private String adminEmail;
    private LocalDateTime loginTimestamp;
    private String ipAddress;
    private String device;
    private String browser;
    private String loginStatus;
    private String emailNotificationStatus;
    private int emailAttempts;
    private String emailError;
}

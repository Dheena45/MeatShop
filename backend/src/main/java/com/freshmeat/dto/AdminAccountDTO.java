package com.freshmeat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class AdminAccountDTO {
    private Long id;
    private String name;
    private String email;
    private String phone;
    private String role;
    private LocalDateTime lastLoginAt;
    private LocalDateTime createdAt;
    private boolean smtpConfigured;
}

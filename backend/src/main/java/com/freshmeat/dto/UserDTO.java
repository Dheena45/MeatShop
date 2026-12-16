package com.freshmeat.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
public class UserDTO {
    private Long id;
    private String name;
    private String email;
    private String phone;
    private String mobileNumber;
    private String profileImage;
    private String role;
    private Boolean enabled;
    private Boolean mobileVerified;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private LocalDateTime lastLoginAt;
    private List<DeliveryAddressDTO> addresses;
}

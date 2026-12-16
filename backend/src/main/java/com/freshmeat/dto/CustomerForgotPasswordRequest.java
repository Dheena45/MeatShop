package com.freshmeat.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class CustomerForgotPasswordRequest {

    @NotBlank(message = "Mobile number is required")
    private String mobileNumber;
}

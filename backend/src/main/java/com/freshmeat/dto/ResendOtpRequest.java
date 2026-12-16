package com.freshmeat.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class ResendOtpRequest {

    @NotBlank(message = "Mobile number is required")
    private String mobileNumber;

    private String purpose;
}

package com.freshmeat.dto;

import lombok.Data;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

@Data
public class DeliveryAddressDTO {
    private Long id;
    private String label;
    private String addressType;
    private String doorNumber;
    private String towerFloor;
    private String street;
    private String area;
    private String landmark;

    @NotBlank(message = "City is required")
    private String city;

    private String state;

    @NotBlank(message = "Pincode is required")
    @Pattern(regexp = "^[0-9]{6}$", message = "Pincode must be 6 digits")
    private String pincode;

    private String receiverName;

    @Pattern(regexp = "^$|^[6-9][0-9]{9}$", message = "Enter a valid 10-digit mobile number")
    private String receiverPhone;

    private String contactType;
    private Double latitude;
    private Double longitude;

    private Boolean isDefault = false;
}

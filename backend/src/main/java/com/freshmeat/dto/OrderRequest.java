package com.freshmeat.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class OrderRequest {

    private Long addressId;

    private String customerName;

    private String customerPhone;

    private String customerEmail;

    private String deliveryDoor;

    private String deliveryStreet;

    private String deliveryArea;

    private String deliveryCity;

    private String deliveryState;

    private String deliveryPincode;

    private String deliverySlot;

    @NotBlank(message = "Payment method is required")
    private String paymentMethod;

    private String paymentChannel;

    private String idempotencyKey;

    private String notes;

    private String couponCode;

    private List<Long> cartItemIds = new ArrayList<>();
}

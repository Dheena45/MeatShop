package com.freshmeat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class PaymentHistoryDTO {
    private Long orderId;
    private String orderNumber;
    private BigDecimal amount;
    private String currency;
    private String paymentMethod;
    private String paymentChannel;
    private String paymentStatus;
    private String orderStatus;
    private String transactionRef;
    private String gateway;
    private String failureReason;
    private LocalDateTime paidAt;
    private LocalDateTime createdAt;
}

package com.freshmeat.entity;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.AccessType;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Document(collection = "payment_sessions")
@AccessType(AccessType.Type.FIELD)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class PaymentSession {

    @Id
    private Long id;

    @Indexed(name = "idx_paysess_token", unique = true)
    private String sessionToken;

    @Indexed(name = "idx_paysess_user")
    private Long userId;

    private Long addressId;

    private String paymentChannel;

    private String gateway;

    private String gatewayOrderId;

    private BigDecimal amount;

    private String currency = "INR";

    private String status; // INITIATED, VERIFIED, FAILED, CANCELLED

    private String hmacSignature;

    private String idempotencyKey;

    private String couponCode;

    private String notes;

    private Long orderId;

    private String transactionRef;

    private String failureReason;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}

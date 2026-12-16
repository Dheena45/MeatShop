package com.freshmeat.controller;

import com.freshmeat.dto.PaymentHistoryDTO;
import com.freshmeat.exception.ApiResponse;
import com.freshmeat.service.PaymentGatewayService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    @Autowired
    private PaymentGatewayService paymentGatewayService;

    @GetMapping("/config")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getConfig() {
        return ResponseEntity.ok(ApiResponse.ok(paymentGatewayService.getConfig()));
    }

    @GetMapping("/my-history")
    public ResponseEntity<ApiResponse<List<PaymentHistoryDTO>>> getMyPaymentHistory() {
        return ResponseEntity.ok(ApiResponse.ok(paymentGatewayService.getMyPaymentHistory()));
    }

    @PostMapping("/initiate")
    public ResponseEntity<ApiResponse<Map<String, Object>>> initiatePayment(@RequestBody Map<String, Object> body) {
        Long addressId = body != null && body.get("addressId") != null
                ? Long.valueOf(String.valueOf(body.get("addressId"))) : null;
        String paymentChannel = body != null && body.get("paymentChannel") != null
                ? String.valueOf(body.get("paymentChannel")) : "UPI";
        String couponCode = body != null && body.get("couponCode") != null
                ? String.valueOf(body.get("couponCode")) : null;
        String notes = body != null && body.get("notes") != null
                ? String.valueOf(body.get("notes")) : null;
        String idempotencyKey = body != null && body.get("idempotencyKey") != null
                ? String.valueOf(body.get("idempotencyKey")) : null;

        return ResponseEntity.ok(ApiResponse.ok(
                paymentGatewayService.initiatePayment(addressId, paymentChannel, couponCode, notes, idempotencyKey)));
    }

    @PostMapping("/verify")
    public ResponseEntity<ApiResponse<Map<String, Object>>> verifyPayment(@RequestBody Map<String, Object> body) {
        String sessionToken = body != null && body.get("sessionToken") != null
                ? String.valueOf(body.get("sessionToken")) : null;
        String outcome = body != null && body.get("outcome") != null
                ? String.valueOf(body.get("outcome")) : "SUCCESS";
        String gatewayOrderId = body != null && body.get("gatewayOrderId") != null
                ? String.valueOf(body.get("gatewayOrderId")) : null;
        String gatewayPaymentId = body != null && body.get("gatewayPaymentId") != null
                ? String.valueOf(body.get("gatewayPaymentId")) : null;
        String signature = body != null && body.get("signature") != null
                ? String.valueOf(body.get("signature")) : null;
        String failureReason = body != null && body.get("failureReason") != null
                ? String.valueOf(body.get("failureReason")) : null;

        return ResponseEntity.ok(ApiResponse.ok(
                paymentGatewayService.verifyPayment(sessionToken, outcome, gatewayOrderId, gatewayPaymentId, signature, failureReason)));
    }
}

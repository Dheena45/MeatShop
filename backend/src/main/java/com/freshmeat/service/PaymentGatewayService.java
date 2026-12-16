package com.freshmeat.service;

import com.freshmeat.dto.OrderDTO;
import com.freshmeat.dto.OrderRequest;
import com.freshmeat.dto.PaymentHistoryDTO;
import com.freshmeat.entity.PaymentSession;
import com.freshmeat.entity.User;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.ConflictException;
import com.freshmeat.exception.ResourceNotFoundException;
import com.freshmeat.exception.ServiceUnavailableException;
import com.freshmeat.exception.UnauthorizedException;
import com.freshmeat.repository.PaymentSessionRepository;
import com.freshmeat.repository.SequenceGenerator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class PaymentGatewayService {

    private static final Set<String> ONLINE_CHANNELS = Set.of(
            "UPI_GPAY", "UPI_PHONEPE", "UPI_PAYTM", "UPI",
            "CREDIT_CARD", "DEBIT_CARD", "NET_BANKING"
    );

    @Autowired
    private AuthService authService;

    @Autowired
    private OrderService orderService;

    @Autowired
    private PaymentSessionRepository paymentSessionRepository;

    @Autowired
    private SequenceGenerator sequenceGenerator;

    @Value("${app.payment.gateway:cod_only}")
    private String configuredGateway;

    @Value("${app.payment.cod.enabled:true}")
    private boolean codEnabled;

    @Value("${app.payment.razorpay.key-id:}")
    private String razorpayKeyId;

    @Value("${app.payment.razorpay.key-secret:}")
    private String razorpayKeySecret;

    private final RestClient restClient = RestClient.create();

    public String resolveActiveGateway() {
        if ("cod_only".equalsIgnoreCase(configuredGateway)) {
            return "cod_only";
        }
        if (razorpayKeyId != null && !razorpayKeyId.isBlank()
                && razorpayKeySecret != null && !razorpayKeySecret.isBlank()) {
            return "razorpay";
        }
        return "cod_only";
    }

    public Map<String, Object> getConfig() {
        String gateway = resolveActiveGateway();
        boolean onlineEnabled = "razorpay".equals(gateway);

        List<String> supportedMethods = new ArrayList<>();
        if (onlineEnabled) {
            supportedMethods.addAll(List.of(
                    "UPI_GPAY", "UPI_PHONEPE", "UPI_PAYTM", "UPI",
                    "CREDIT_CARD", "DEBIT_CARD", "NET_BANKING"
            ));
        }
        if (codEnabled) {
            supportedMethods.add("CASH_ON_DELIVERY");
        }

        Map<String, Object> config = new LinkedHashMap<>();
        config.put("gateway", gateway);
        config.put("onlineEnabled", onlineEnabled);
        config.put("codEnabled", codEnabled);
        config.put("supportedMethods", supportedMethods);
        if (onlineEnabled) {
            config.put("razorpayKeyId", razorpayKeyId.trim());
        }
        return config;
    }

    public Map<String, Object> initiatePayment(Long addressId, String paymentChannel, String couponCode,
                                                String notes, String idempotencyKey) {
        User user = authService.getCurrentUser();
        String gateway = resolveActiveGateway();
        if (!"razorpay".equals(gateway)) {
            throw new ServiceUnavailableException(
                    "Online payment gateway is not configured. Please use Cash on Delivery.");
        }

        String normalizedChannel = paymentChannel == null ? "UPI" : paymentChannel.trim().toUpperCase();
        if (!ONLINE_CHANNELS.contains(normalizedChannel)) {
            throw new BadRequestException("Unsupported online payment method: " + paymentChannel);
        }

        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            PaymentSession existing = paymentSessionRepository
                    .findByUserIdAndIdempotencyKey(user.getId(), idempotencyKey.trim())
                    .orElse(null);
            if (existing != null && "VERIFIED".equals(existing.getStatus()) && existing.getOrderId() != null) {
                OrderDTO order = orderService.getOrderForUser(existing.getOrderId());
                Map<String, Object> out = new LinkedHashMap<>();
                out.put("alreadyCompleted", true);
                out.put("order", order);
                return out;
            }
        }

        OrderRequest req = new OrderRequest();
        req.setAddressId(addressId);
        req.setPaymentMethod("ONLINE");
        req.setPaymentChannel(normalizedChannel);
        req.setCouponCode(couponCode);
        req.setNotes(notes);
        BigDecimal payableAmount = orderService.validateAndComputePayableTotal(user, req);

        String sessionToken = "PAY-" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase();
        String gatewayOrderId = createRazorpayOrder(payableAmount, sessionToken);

        PaymentSession session = new PaymentSession();
        session.setId(sequenceGenerator.nextId(PaymentSession.class.getName()));
        session.setSessionToken(sessionToken);
        session.setUserId(user.getId());
        session.setAddressId(addressId);
        session.setPaymentChannel(normalizedChannel);
        session.setGateway(gateway);
        session.setGatewayOrderId(gatewayOrderId);
        session.setAmount(payableAmount);
        session.setCurrency("INR");
        session.setStatus("INITIATED");
        session.setIdempotencyKey(idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null);
        session.setCouponCode(couponCode);
        session.setNotes(notes);
        session.setCreatedAt(LocalDateTime.now());
        session.setUpdatedAt(LocalDateTime.now());
        paymentSessionRepository.save(session);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("alreadyCompleted", false);
        result.put("sessionToken", session.getSessionToken());
        result.put("gateway", gateway);
        result.put("gatewayOrderId", gatewayOrderId);
        result.put("amount", payableAmount);
        result.put("amountInPaise", payableAmount.multiply(BigDecimal.valueOf(100)).longValue());
        result.put("currency", "INR");
        result.put("paymentChannel", normalizedChannel);
        result.put("razorpayKeyId", razorpayKeyId.trim());
        return result;
    }

    public Map<String, Object> verifyPayment(String sessionToken, String outcome, String gatewayOrderId,
                                              String gatewayPaymentId, String signature, String failureReason) {
        User user = authService.getCurrentUser();
        if (sessionToken == null || sessionToken.isBlank()) {
            throw new BadRequestException("Missing payment session token.");
        }

        PaymentSession session = paymentSessionRepository.findBySessionToken(sessionToken.trim())
                .orElseThrow(() -> new ResourceNotFoundException("Payment session not found."));

        if (!user.getId().equals(session.getUserId())) {
            throw new UnauthorizedException("You do not have access to this payment session.");
        }

        if ("VERIFIED".equals(session.getStatus()) && session.getOrderId() != null) {
            OrderDTO existingOrder = orderService.getOrderForUser(session.getOrderId());
            return Map.of(
                    "verified", true,
                    "status", "PAID",
                    "order", existingOrder
            );
        }

        String normalizedOutcome = outcome == null ? "SUCCESS" : outcome.trim().toUpperCase();
        if ("FAILED".equals(normalizedOutcome) || "CANCELLED".equals(normalizedOutcome)) {
            session.setStatus(normalizedOutcome);
            session.setFailureReason(failureReason != null && !failureReason.isBlank()
                    ? failureReason.trim()
                    : ("CANCELLED".equals(normalizedOutcome) ? "Payment cancelled by customer." : "Payment failed at gateway."));
            session.setUpdatedAt(LocalDateTime.now());
            paymentSessionRepository.save(session);
            return Map.of(
                    "verified", false,
                    "status", normalizedOutcome,
                    "message", session.getFailureReason()
            );
        }

        if (!"SUCCESS".equals(normalizedOutcome)) {
            throw new BadRequestException("Unsupported payment outcome: " + normalizedOutcome);
        }

        if ("FAILED".equals(session.getStatus()) || "CANCELLED".equals(session.getStatus())) {
            throw new ConflictException("This payment attempt is no longer active. Please retry payment.");
        }

        if (!"razorpay".equals(session.getGateway())) {
            throw new ServiceUnavailableException("Online payment gateway is not configured.");
        }

        if (gatewayOrderId == null || gatewayPaymentId == null || signature == null) {
            throw new BadRequestException("Missing payment verification parameters.");
        }
        if (!session.getGatewayOrderId().equals(gatewayOrderId.trim())) {
            throw new BadRequestException("Mismatched gateway order reference.");
        }
        if (razorpayKeySecret == null || razorpayKeySecret.isBlank()) {
            throw new ServiceUnavailableException("Payment gateway secret is not configured.");
        }

        String expected = hmacSha256Hex(gatewayOrderId.trim() + "|" + gatewayPaymentId.trim(), razorpayKeySecret.trim());
        if (!constantTimeEquals(expected, signature.trim())) {
            session.setStatus("FAILED");
            session.setFailureReason("Payment signature verification failed.");
            session.setUpdatedAt(LocalDateTime.now());
            paymentSessionRepository.save(session);
            throw new BadRequestException("Payment signature verification failed.");
        }

        String transactionRef = gatewayPaymentId.trim();

        OrderRequest orderRequest = new OrderRequest();
        orderRequest.setAddressId(session.getAddressId());
        orderRequest.setPaymentMethod("ONLINE");
        orderRequest.setPaymentChannel(session.getPaymentChannel());
        orderRequest.setCouponCode(session.getCouponCode());
        orderRequest.setNotes(session.getNotes());
        orderRequest.setIdempotencyKey(session.getIdempotencyKey() != null
                ? session.getIdempotencyKey()
                : session.getSessionToken());

        OrderDTO order = orderService.placeVerifiedOnlineOrder(user, orderRequest, transactionRef);

        session.setStatus("VERIFIED");
        session.setOrderId(order.getId());
        session.setTransactionRef(transactionRef);
        session.setUpdatedAt(LocalDateTime.now());
        paymentSessionRepository.save(session);

        return Map.of(
                "verified", true,
                "status", "PAID",
                "order", order
        );
    }

    @SuppressWarnings("unchecked")
    private String createRazorpayOrder(BigDecimal amount, String receipt) {
        try {
            long paise = amount.multiply(BigDecimal.valueOf(100)).longValue();
            String auth = Base64.getEncoder().encodeToString(
                    (razorpayKeyId.trim() + ":" + razorpayKeySecret.trim()).getBytes(StandardCharsets.UTF_8));
            Map<String, Object> body = Map.of(
                    "amount", paise,
                    "currency", "INR",
                    "receipt", receipt
            );
            Map<String, Object> resp = restClient.post()
                    .uri("https://api.razorpay.com/v1/orders")
                    .header("Authorization", "Basic " + auth)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(Map.class);
            if (resp == null || resp.get("id") == null) {
                throw new ServiceUnavailableException("Failed to create payment order with gateway.");
            }
            return String.valueOf(resp.get("id"));
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ServiceUnavailableException("Could not reach payment gateway: " + ex.getMessage());
        }
    }

    String hmacSha256Hex(String payload, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] raw = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(raw.length * 2);
            for (byte b : raw) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("HMAC calculation failed", e);
        }
    }

    private boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) return false;
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    public List<PaymentHistoryDTO> getMyPaymentHistory() {
        User user = authService.getCurrentUser();
        List<OrderDTO> orders = orderService.getMyOrders();
        List<PaymentSession> sessions = paymentSessionRepository.findByUserIdOrderByCreatedAtDesc(user.getId());

        Map<Long, PaymentSession> sessionByOrderId = new LinkedHashMap<>();
        List<PaymentHistoryDTO> result = new ArrayList<>();

        for (PaymentSession s : sessions) {
            if (s.getOrderId() != null) {
                sessionByOrderId.putIfAbsent(s.getOrderId(), s);
            }
        }

        for (OrderDTO o : orders) {
            PaymentSession s = sessionByOrderId.get(o.getId());
            PaymentHistoryDTO dto = new PaymentHistoryDTO();
            dto.setOrderId(o.getId());
            dto.setOrderNumber(o.getOrderNumber());
            dto.setAmount(o.getPaidAmount() != null ? o.getPaidAmount() : o.getGrandTotal());
            dto.setCurrency("INR");
            dto.setPaymentMethod(o.getPaymentMethod());
            dto.setPaymentChannel(o.getPaymentChannel());
            dto.setPaymentStatus(o.getPaymentStatus());
            dto.setOrderStatus(o.getStatus());
            dto.setTransactionRef(o.getTransactionRef());
            dto.setGateway(s != null ? s.getGateway() : ("CASH_ON_DELIVERY".equalsIgnoreCase(o.getPaymentMethod()) ? "cod" : "online"));
            dto.setFailureReason(s != null ? s.getFailureReason() : null);
            dto.setPaidAt(o.getPaidAt());
            dto.setCreatedAt(o.getCreatedAt());
            result.add(dto);
        }

        for (PaymentSession s : sessions) {
            if (s.getOrderId() == null) {
                PaymentHistoryDTO dto = new PaymentHistoryDTO();
                dto.setOrderId(null);
                dto.setOrderNumber(s.getGatewayOrderId() != null ? s.getGatewayOrderId() : s.getSessionToken());
                dto.setAmount(s.getAmount());
                dto.setCurrency(s.getCurrency() != null ? s.getCurrency() : "INR");
                dto.setPaymentMethod("ONLINE");
                dto.setPaymentChannel(s.getPaymentChannel());
                dto.setPaymentStatus(s.getStatus());
                dto.setOrderStatus("NOT_PLACED");
                dto.setTransactionRef(s.getTransactionRef());
                dto.setGateway(s.getGateway());
                dto.setFailureReason(s.getFailureReason());
                dto.setPaidAt(null);
                dto.setCreatedAt(s.getCreatedAt());
                result.add(dto);
            }
        }

        result.sort((a, b) -> {
            LocalDateTime da = a.getCreatedAt();
            LocalDateTime db = b.getCreatedAt();
            if (da == null && db == null) return 0;
            if (da == null) return 1;
            if (db == null) return -1;
            return db.compareTo(da);
        });
        return result;
    }
}

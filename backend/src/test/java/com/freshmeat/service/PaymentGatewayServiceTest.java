package com.freshmeat.service;

import com.freshmeat.dto.OrderDTO;
import com.freshmeat.entity.PaymentSession;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.ServiceUnavailableException;
import com.freshmeat.repository.PaymentSessionRepository;
import com.freshmeat.repository.SequenceGenerator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentGatewayServiceTest {

    @Mock
    private AuthService authService;

    @Mock
    private OrderService orderService;

    @Mock
    private PaymentSessionRepository paymentSessionRepository;

    @Mock
    private SequenceGenerator sequenceGenerator;

    @InjectMocks
    private PaymentGatewayService paymentGatewayService;

    private User customer;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(paymentGatewayService, "configuredGateway", "cod_only");
        ReflectionTestUtils.setField(paymentGatewayService, "codEnabled", true);
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeyId", "");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeySecret", "");

        customer = new User();
        customer.setId(42L);
        customer.setPhone("9876543210");
        customer.setRole(Role.CUSTOMER);
    }

    @Test
    @SuppressWarnings("unchecked")
    void getConfig_enablesOnlineMethodsOnlyWhenGatewayConfigured_andNeverExposesSecret() {
        Map<String, Object> codConfig = paymentGatewayService.getConfig();
        assertEquals("cod_only", codConfig.get("gateway"));
        assertEquals(false, codConfig.get("onlineEnabled"));
        assertEquals(true, codConfig.get("codEnabled"));
        assertEquals(List.of("CASH_ON_DELIVERY"), codConfig.get("supportedMethods"));
        assertFalse(codConfig.containsKey("razorpayKeySecret"));

        ReflectionTestUtils.setField(paymentGatewayService, "configuredGateway", "razorpay");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeyId", "rzp_test_12345");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeySecret", "super_secret_key");

        Map<String, Object> rzpConfig = paymentGatewayService.getConfig();
        assertEquals("razorpay", rzpConfig.get("gateway"));
        assertEquals(true, rzpConfig.get("onlineEnabled"));
        assertEquals("rzp_test_12345", rzpConfig.get("razorpayKeyId"));
        assertFalse(rzpConfig.containsKey("razorpayKeySecret"));
        List<String> methods = (List<String>) rzpConfig.get("supportedMethods");
        assertTrue(methods.contains("UPI_GPAY"));
        assertTrue(methods.contains("CREDIT_CARD"));
        assertTrue(methods.contains("CASH_ON_DELIVERY"));
    }

    @Test
    void initiatePayment_throwsServiceUnavailable_whenGatewayNotConfigured() {
        when(authService.getCurrentUser()).thenReturn(customer);
        assertThrows(ServiceUnavailableException.class, () ->
                paymentGatewayService.initiatePayment(7L, "UPI_GPAY", null, null, "idem-1"));
    }

    @Test
    void verifyPayment_verifiesRazorpaySignature_andIsIdempotent() {
        ReflectionTestUtils.setField(paymentGatewayService, "configuredGateway", "razorpay");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeyId", "rzp_test_12345");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeySecret", "super_secret_key");

        when(authService.getCurrentUser()).thenReturn(customer);

        PaymentSession savedSession = new PaymentSession();
        savedSession.setId(100L);
        savedSession.setSessionToken("PAY-RZP-100");
        savedSession.setUserId(42L);
        savedSession.setAddressId(7L);
        savedSession.setPaymentChannel("UPI_GPAY");
        savedSession.setGateway("razorpay");
        savedSession.setGatewayOrderId("order_rzp_001");
        savedSession.setAmount(new BigDecimal("499.00"));
        savedSession.setStatus("INITIATED");
        savedSession.setIdempotencyKey("idem-1");

        String validSig = paymentGatewayService.hmacSha256Hex("order_rzp_001|pay_rzp_999", "super_secret_key");

        OrderDTO createdOrder = new OrderDTO();
        createdOrder.setId(501L);
        createdOrder.setOrderNumber("FM-20261209-1234");
        createdOrder.setPaymentStatus("PAID");
        createdOrder.setStatus("CONFIRMED");
        createdOrder.setGrandTotal(new BigDecimal("499.00"));

        when(paymentSessionRepository.findBySessionToken("PAY-RZP-100")).thenReturn(Optional.of(savedSession));
        when(orderService.placeVerifiedOnlineOrder(eq(customer), any(), eq("pay_rzp_999"))).thenReturn(createdOrder);

        Map<String, Object> verified = paymentGatewayService.verifyPayment(
                "PAY-RZP-100", "SUCCESS", "order_rzp_001", "pay_rzp_999", validSig, null);

        assertEquals(true, verified.get("verified"));
        assertEquals("PAID", verified.get("status"));
        assertEquals(createdOrder, verified.get("order"));
        assertEquals("VERIFIED", savedSession.getStatus());

        when(orderService.getOrderForUser(501L)).thenReturn(createdOrder);
        Map<String, Object> duplicate = paymentGatewayService.verifyPayment(
                "PAY-RZP-100", "SUCCESS", "order_rzp_001", "pay_rzp_999", validSig, null);
        assertEquals(true, duplicate.get("verified"));
        verify(orderService, times(1)).placeVerifiedOnlineOrder(eq(customer), any(), anyString());
    }

    @Test
    void verifyPayment_rejectsTamperedSignature_andHandlesFailedWithoutClearingCart() {
        ReflectionTestUtils.setField(paymentGatewayService, "configuredGateway", "razorpay");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeyId", "rzp_test_12345");
        ReflectionTestUtils.setField(paymentGatewayService, "razorpayKeySecret", "super_secret_key");

        when(authService.getCurrentUser()).thenReturn(customer);
        PaymentSession session = new PaymentSession();
        session.setId(101L);
        session.setSessionToken("PAY-TEST-101");
        session.setUserId(42L);
        session.setGateway("razorpay");
        session.setGatewayOrderId("order_rzp_101");
        session.setAmount(new BigDecimal("350.00"));
        session.setStatus("INITIATED");

        when(paymentSessionRepository.findBySessionToken("PAY-TEST-101")).thenReturn(Optional.of(session));
        when(paymentSessionRepository.save(any(PaymentSession.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThrows(BadRequestException.class, () ->
                paymentGatewayService.verifyPayment("PAY-TEST-101", "SUCCESS", "order_rzp_101", "pay_1", "tampered-sig", null));

        session.setStatus("INITIATED");
        Map<String, Object> failed = paymentGatewayService.verifyPayment(
                "PAY-TEST-101", "FAILED", null, null, null, "Bank declined");
        assertEquals(false, failed.get("verified"));
        assertEquals("FAILED", failed.get("status"));
        verify(orderService, never()).placeVerifiedOnlineOrder(any(), any(), any());
    }
}

package com.freshmeat.controller;

import com.freshmeat.config.SecurityConfig;
import com.freshmeat.dto.OrderDTO;
import com.freshmeat.dto.ProductDTO;
import com.freshmeat.entity.CustomerFavourite;
import com.freshmeat.entity.DeliveryAddress;
import com.freshmeat.entity.Product;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.repository.AdminLoginHistoryRepository;
import com.freshmeat.repository.CartRepository;
import com.freshmeat.repository.CustomerFavouriteRepository;
import com.freshmeat.repository.DeliveryAddressRepository;
import com.freshmeat.repository.OtpVerificationRepository;
import com.freshmeat.repository.PasswordResetTokenRepository;
import com.freshmeat.repository.PaymentSessionRepository;
import com.freshmeat.repository.ProductRepository;
import com.freshmeat.repository.SequenceGenerator;
import com.freshmeat.repository.UserRepository;
import com.freshmeat.security.CustomUserDetailsService;
import com.freshmeat.security.JwtAuthFilter;
import com.freshmeat.security.JwtUtil;
import com.freshmeat.service.AuthService;
import com.freshmeat.service.ConfigurableSmsProvider;
import com.freshmeat.service.EmailNotificationService;
import com.freshmeat.service.FileStorageService;
import com.freshmeat.service.OrderService;
import com.freshmeat.service.OtpService;
import com.freshmeat.service.PaymentGatewayService;
import com.freshmeat.service.ProductService;
import com.freshmeat.service.RateLimitService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = {ProfileController.class, PaymentController.class, FavouriteController.class})
@Import({
        SecurityConfig.class,
        JwtAuthFilter.class,
        JwtUtil.class,
        CustomUserDetailsService.class,
        AuthService.class,
        OtpService.class,
        RateLimitService.class,
        ConfigurableSmsProvider.class,
        PaymentGatewayService.class
})
@TestPropertySource(properties = {
        "app.jwt.secret=freshmeat-test-jwt-secret-key-that-is-long-enough-for-hs256",
        "app.jwt.expiration=86400000",
        "app.otp.dev-mode=true",
        "app.cookie.secure=false"
})
class CustomerAccountApiTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @MockitoBean
    private UserRepository userRepository;
    @MockitoBean
    private CartRepository cartRepository;
    @MockitoBean
    private DeliveryAddressRepository deliveryAddressRepository;
    @MockitoBean
    private PasswordResetTokenRepository passwordResetTokenRepository;
    @MockitoBean
    private OtpVerificationRepository otpVerificationRepository;
    @MockitoBean
    private FileStorageService fileStorageService;
    @MockitoBean
    private OrderService orderService;
    @MockitoBean
    private PaymentSessionRepository paymentSessionRepository;
    @MockitoBean
    private SequenceGenerator sequenceGenerator;
    @MockitoBean
    private CustomerFavouriteRepository favouriteRepository;
    @MockitoBean
    private ProductRepository productRepository;
    @MockitoBean
    private ProductService productService;
    @MockitoBean
    private AdminLoginHistoryRepository adminLoginHistoryRepository;
    @MockitoBean
    private EmailNotificationService emailNotificationService;

    private User customer;
    private String customerToken;

    @BeforeEach
    void setUp() {
        customer = new User();
        customer.setId(10L);
        customer.setPhone("9876543210");
        customer.setName("Arjun");
        customer.setProfileImage("/uploads/avatar.jpg");
        customer.setRole(Role.CUSTOMER);
        customer.setEnabled(true);
        customer.setMobileVerified(true);
        customer.setTokenVersion(1);

        when(userRepository.findByEmailIgnoreCase("9876543210")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(customer));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        customerToken = jwtUtil.generateToken(10L, "9876543210", "CUSTOMER", 1);
    }

    @Test
    void customerCanRemoveProfilePhoto() throws Exception {
        mockMvc.perform(delete("/api/profile/photo")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.profileImage").doesNotExist());
    }

    @Test
    void customerCanSetDefaultAddressOnlyForOwnAddress() throws Exception {
        DeliveryAddress own = new DeliveryAddress();
        own.setId(5L);
        own.setUser(customer);
        own.setCity("Chennai");
        own.setPincode("600001");
        own.setIsDefault(false);

        User other = new User();
        other.setId(999L);
        DeliveryAddress foreign = new DeliveryAddress();
        foreign.setId(6L);
        foreign.setUser(other);
        foreign.setCity("Mumbai");
        foreign.setPincode("400001");

        when(deliveryAddressRepository.findById(5L)).thenReturn(Optional.of(own));
        when(deliveryAddressRepository.findById(6L)).thenReturn(Optional.of(foreign));
        when(deliveryAddressRepository.findByUserIdOrderByIsDefaultDescCreatedAtDesc(10L))
                .thenReturn(List.of(own));
        when(deliveryAddressRepository.save(any(DeliveryAddress.class))).thenAnswer(inv -> inv.getArgument(0));

        mockMvc.perform(put("/api/addresses/5/default")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.isDefault").value(true));

        mockMvc.perform(put("/api/addresses/6/default")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isNotFound());
    }

    @Test
    void customerCanManageFavouritesAndViewPaymentHistory() throws Exception {
        Product chicken = new Product();
        chicken.setId(101L);
        chicken.setName("Chicken Curry Cut");
        ProductDTO chickenDto = new ProductDTO();
        chickenDto.setId(101L);
        chickenDto.setName("Chicken Curry Cut");
        chickenDto.setPricePerKg(new BigDecimal("180"));

        CustomerFavourite fav = new CustomerFavourite();
        fav.setId(1L);
        fav.setUserId(10L);
        fav.setProductId(101L);

        when(productRepository.findById(101L)).thenReturn(Optional.of(chicken));
        when(productService.toDTO(chicken)).thenReturn(chickenDto);
        when(favouriteRepository.findByUserIdAndProductId(10L, 101L)).thenReturn(Optional.empty());
        when(favouriteRepository.findByUserIdOrderByCreatedAtDesc(10L)).thenReturn(List.of(fav));

        mockMvc.perform(post("/api/favourites/101")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("Chicken Curry Cut"));

        mockMvc.perform(get("/api/favourites")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value(101));

        mockMvc.perform(delete("/api/favourites/101")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk());

        OrderDTO order = new OrderDTO();
        order.setId(77L);
        order.setOrderNumber("FM-2026-0077");
        order.setGrandTotal(new BigDecimal("360"));
        order.setPaymentMethod("CASH_ON_DELIVERY");
        order.setPaymentStatus("PENDING");
        order.setStatus("PLACED");
        order.setCreatedAt(LocalDateTime.now());
        when(orderService.getMyOrders()).thenReturn(List.of(order));
        when(paymentSessionRepository.findByUserIdOrderByCreatedAtDesc(10L)).thenReturn(List.of());

        mockMvc.perform(get("/api/payments/my-history")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].orderNumber").value("FM-2026-0077"))
                .andExpect(jsonPath("$.data[0].paymentStatus").value("PENDING"));
    }
}

package com.freshmeat.service;

import com.freshmeat.dto.DeliveryInfoDTO;
import com.freshmeat.dto.OrderDTO;
import com.freshmeat.dto.OrderLineDTO;
import com.freshmeat.dto.OrderRequest;
import com.freshmeat.entity.*;
import com.freshmeat.enums.DeliveryAssignmentStatus;
import com.freshmeat.enums.OrderStatus;
import com.freshmeat.enums.PaymentMethod;
import com.freshmeat.enums.PaymentStatus;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.ConflictException;
import com.freshmeat.exception.ResourceNotFoundException;
import com.freshmeat.exception.StockException;
import com.freshmeat.exception.UnauthorizedException;
import com.freshmeat.repository.CartItemRepository;
import com.freshmeat.repository.DeliveryAssignmentRepository;
import com.freshmeat.repository.OrderRepository;
import com.freshmeat.repository.ProductRepository;
import com.freshmeat.repository.SequenceGenerator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class OrderService {

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private SequenceGenerator sequenceGenerator;

    @Autowired
    private CartService cartService;

    @Autowired
    private CartItemRepository cartItemRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private AuthService authService;

    @Autowired
    private PaymentService paymentService;

    @Autowired
    private DeliveryInfoMapper deliveryInfoMapper;

    @Autowired
    private DeliveryAssignmentRepository deliveryAssignmentRepository;

    @Autowired
    private com.freshmeat.repository.DeliveryAddressRepository deliveryAddressRepository;

    private static final BigDecimal DELIVERY_CHARGE = new BigDecimal("40");
    private static final BigDecimal FREE_DELIVERY_THRESHOLD = new BigDecimal("499");
    private static final BigDecimal TAX_RATE = new BigDecimal("0.00"); // 0% for simplicity, adjustable

    // Admin status updates must move forward exactly one step on the happy-path
    // sequence; every other transition (jumping ahead, going back, cancelling
    // via status update) is rejected with a 409 Conflict. Every order is created
    // PLACED: online orders stay there until the payment gateway confirms payment
    // (confirmOnlinePayment), COD orders stay there until the admin confirms
    // them. Both then follow the same fulfilment sequence:
    //   PLACED -> CONFIRMED -> PREPARING -> READY_FOR_PICKUP
    //          -> OUT_FOR_DELIVERY -> DELIVERED
    // READY_FOR_PICKUP -> OUT_FOR_DELIVERY and OUT_FOR_DELIVERY -> DELIVERED are
    // the two hand-over steps reserved for the assigned Delivery Boy.
    private static final Map<OrderStatus, OrderStatus> NEXT_STATUS = new EnumMap<>(OrderStatus.class);

    static {
        NEXT_STATUS.put(OrderStatus.PLACED, OrderStatus.CONFIRMED);
        NEXT_STATUS.put(OrderStatus.CONFIRMED, OrderStatus.PREPARING);
        NEXT_STATUS.put(OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP);
        NEXT_STATUS.put(OrderStatus.READY_FOR_PICKUP, OrderStatus.OUT_FOR_DELIVERY);
        NEXT_STATUS.put(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED);
    }

    /**
     * Checkout.
     * <p>
     * Order, line items and payment form a <b>single</b> document, so the whole
     * checkout is one insert: nothing can half-succeed. Product stock and the
     * cart rows live in other collections and are written separately (Mongo has
     * no cross-document atomicity without a transaction), so the order document
     * — the thing the customer is waiting for — is written last, after every
     * precondition has been validated.
     */
    public OrderDTO placeOrder(OrderRequest request) {
        User user = authService.getCurrentUser();
        return createOrderInternal(user, request, false, null);
    }

    /**
     * Creates an already-verified ONLINE order (status CONFIRMED, payment PAID)
     * only after the payment gateway signature has been verified on the backend.
     */
    public OrderDTO placeVerifiedOnlineOrder(User user, OrderRequest request, String transactionRef) {
        return createOrderInternal(user, request, true, transactionRef);
    }

    /**
     * Validates cart, stock, and address, and returns the authoritative backend
     * grand total before initiating an online payment session.
     */
    public BigDecimal validateAndComputePayableTotal(User user, OrderRequest request) {
        resolveAddressAndContact(user, request);
        List<CartItem> selectedItems = resolveSelectedCartItems(user, request);
        validateStock(selectedItems);
        return calculateTotals(user, selectedItems, request.getCouponCode()).grandTotal;
    }

    private OrderDTO createOrderInternal(User user, OrderRequest request, boolean verifiedOnlinePaid, String transactionRef) {
        String idempotencyKey = request.getIdempotencyKey() != null && !request.getIdempotencyKey().isBlank()
                ? request.getIdempotencyKey().trim()
                : null;
        if (idempotencyKey != null) {
            Order existing = orderRepository.findByUserIdAndIdempotencyKey(user.getId(), idempotencyKey).orElse(null);
            if (existing != null) {
                return toDTO(existing);
            }
        }

        resolveAddressAndContact(user, request);
        List<CartItem> selectedItems = resolveSelectedCartItems(user, request);

        validateStock(selectedItems);

        BigdecimalHelper helper = calculateTotals(user, selectedItems, request.getCouponCode());

        Order order = new Order();
        order.setUser(user);
        order.setCustomerName(request.getCustomerName());
        order.setCustomerPhone(request.getCustomerPhone());
        order.setSubtotal(helper.subtotal);
        order.setDiscountAmount(helper.discount);
        order.setDeliveryCharge(helper.deliveryCharge);
        order.setTax(helper.tax);
        order.setGrandTotal(helper.grandTotal);
        order.setDeliverySlot(request.getDeliverySlot() != null && !request.getDeliverySlot().isBlank()
                ? request.getDeliverySlot().trim()
                : "Express Delivery");
        order.setDeliveryDoor(request.getDeliveryDoor());
        order.setDeliveryStreet(request.getDeliveryStreet());
        order.setDeliveryArea(request.getDeliveryArea());
        order.setDeliveryCity(request.getDeliveryCity());
        order.setDeliveryState(request.getDeliveryState());
        order.setDeliveryPincode(request.getDeliveryPincode());
        order.setNotes(request.getNotes());
        order.setIdempotencyKey(idempotencyKey);
        order.setOrderNumber(generateOrderNumber());

        for (CartItem item : selectedItems) {
            Product product = item.getProduct();
            OrderItem oi = new OrderItem();
            // Embedded value objects do not pass through the root-document
            // lifecycle callback, so they get their own numeric id here.
            oi.setId(sequenceGenerator.nextId(OrderItem.class.getName()));
            oi.setCreatedAt(LocalDateTime.now());
            oi.setProduct(product);
            oi.setProductName(product.getName());
            oi.setQuantity(item.getQuantity());
            oi.setCuttingOption(item.getCuttingOption());
            oi.setPricePerKg(item.getUnitPrice());

            BigDecimal lineTotal = item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity()));
            oi.setSubtotal(lineTotal);
            order.getItems().add(oi);
        }

        PaymentMethod method = parsePaymentMethod(request.getPaymentMethod());
        String channel = request.getPaymentChannel();

        if (verifiedOnlinePaid) {
            order.setStatus(OrderStatus.CONFIRMED);
            Payment payment = paymentService.createPayment(order, PaymentMethod.ONLINE, channel, order.getGrandTotal());
            payment.setPaymentStatus(PaymentStatus.PAID);
            payment.setPaidAt(LocalDateTime.now());
            if (transactionRef != null && !transactionRef.isBlank()) {
                payment.setTransactionRef(transactionRef.trim());
            }
        } else {
            // Every non-verified order is created PLACED. COD payment itself is
            // always created PENDING and only becomes PAID when cash is collected.
            order.setStatus(OrderStatus.PLACED);
            paymentService.createPayment(order, method, channel, order.getGrandTotal());
        }

        order = orderRepository.save(order);

        for (CartItem item : selectedItems) {
            Product product = item.getProduct();
            product.setStockQuantity(product.getStockQuantity() - item.getQuantity());
            productRepository.save(product);
            cartItemRepository.delete(item);
        }
        cartService.clearAppliedCoupon(user);

        return toDTO(order);
    }

    private List<CartItem> resolveSelectedCartItems(User user, OrderRequest request) {
        List<CartItem> cartItems = cartService.getActiveCartItems(user);
        if (cartItems.isEmpty()) {
            throw new BadRequestException("Your cart is empty");
        }

        List<CartItem> selectedItems = new ArrayList<>();
        if (request.getCartItemIds() != null && !request.getCartItemIds().isEmpty()) {
            for (CartItem item : cartItems) {
                if (request.getCartItemIds().contains(item.getId())) {
                    selectedItems.add(item);
                }
            }
        } else {
            selectedItems.addAll(cartItems);
        }

        if (selectedItems.isEmpty()) {
            throw new BadRequestException("No items selected for order");
        }
        return selectedItems;
    }

    private void resolveAddressAndContact(User user, OrderRequest request) {
        if (request.getAddressId() != null) {
            DeliveryAddress addr = deliveryAddressRepository.findById(request.getAddressId())
                    .orElseThrow(() -> new ResourceNotFoundException("Selected delivery address not found"));
            if (!user.getId().equals(addr.getUserId())) {
                throw new UnauthorizedException("You do not have access to this delivery address");
            }
            if (isBlank(request.getDeliveryDoor())) request.setDeliveryDoor(addr.getDoorNumber());
            if (isBlank(request.getDeliveryStreet())) request.setDeliveryStreet(addr.getStreet());
            if (isBlank(request.getDeliveryArea())) request.setDeliveryArea(addr.getArea());
            if (isBlank(request.getDeliveryCity())) request.setDeliveryCity(addr.getCity());
            if (isBlank(request.getDeliveryState())) request.setDeliveryState(addr.getState());
            if (isBlank(request.getDeliveryPincode())) request.setDeliveryPincode(addr.getPincode());
            if (isBlank(request.getCustomerName())) request.setCustomerName(addr.getReceiverName());
            if (isBlank(request.getCustomerPhone())) request.setCustomerPhone(addr.getReceiverPhone());
        }

        if (isBlank(request.getCustomerName())) {
            request.setCustomerName(!isBlank(user.getName()) ? user.getName().trim() : "Customer");
        }
        if (isBlank(request.getCustomerPhone())) {
            request.setCustomerPhone(user.getPhone());
        }
        if (isBlank(request.getCustomerPhone()) || !request.getCustomerPhone().trim().matches("^[6-9][0-9]{9}$")) {
            throw new BadRequestException("Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.");
        }
        if (isBlank(request.getDeliveryDoor()) || isBlank(request.getDeliveryStreet())
                || isBlank(request.getDeliveryArea()) || isBlank(request.getDeliveryCity())) {
            throw new BadRequestException("Complete delivery address is required.");
        }
        if (isBlank(request.getDeliveryState())) {
            request.setDeliveryState("India");
        }
        if (isBlank(request.getDeliveryPincode()) || !request.getDeliveryPincode().trim().matches("^[0-9]{6}$")) {
            throw new BadRequestException("Pincode must be 6 digits");
        }
    }

    private boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    public OrderDTO getOrderForUser(Long orderId) {
        User user = authService.getCurrentUser();
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found"));
        if (user.getId().equals(order.getUserId())) {
            return toDTO(order);
        }
        if (user.getRole().name().equals("ADMIN")) {
            return toDTO(order);
        }
        throw new UnauthorizedException("You do not have access to this order");
    }

    public List<OrderDTO> getMyOrders() {
        User user = authService.getCurrentUser();
        return orderRepository.findByUserIdOrderByCreatedAtDesc(user.getId())
                .stream()
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    /**
     * Admin read of a single order. Unlike {@link #getOrderForUser} this also
     * carries the delivery block (assignment, delivery boy, timestamps) that
     * the admin Orders and Delivery pages display.
     */
    public OrderDTO getOrderForAdmin(Long orderId) {
        User user = authService.getCurrentUser();
        if (user.getRole() != Role.ADMIN) {
            throw new UnauthorizedException("You do not have access to this order");
        }
        Order order = requireOrder(orderId);
        OrderDTO dto = toDTO(order);
        dto.setDelivery(deliveryInfoMapper.build(order, null));
        return dto;
    }
    public void cancelOrder(Long orderId) {
        User user = authService.getCurrentUser();
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found"));
        if (!user.getId().equals(order.getUserId())) {
            throw new UnauthorizedException("You do not have access to this order");
        }
        if (order.getStatus() == OrderStatus.OUT_FOR_DELIVERY) {
            throw new ConflictException("Order cannot be cancelled because it is already out for delivery.");
        }
        if (order.getStatus() == OrderStatus.DELIVERED) {
            throw new ConflictException("Delivered orders cannot be cancelled.");
        }
        if (order.getStatus() == OrderStatus.CANCELLED) {
            throw new ConflictException("Order is already cancelled.");
        }

        applyCancellation(order);
    }

    private void applyCancellation(Order order) {
        order.setStatus(OrderStatus.CANCELLED);

        // The payment is embedded in the order now, so its status change has to
        // be applied *before* the save — it goes out with the same document.
        Payment payment = order.getPayment();
        if (payment != null && payment.getPaymentStatus() != PaymentStatus.PAID) {
            // Only an unpaid payment (PENDING / FAILED) is closed out. A payment
            // that was already PAID is left exactly as it is: cancelling the
            // order must not fake a refund or erase the fact the money was
            // collected. No refund workflow exists yet, so refunds stay a
            // separate, manual concern; the payment row itself is never deleted.
            payment.setPaymentStatus(PaymentStatus.CANCELLED);
        }

        orderRepository.save(order);

        // A cancelled order must disappear from the delivery board. The
        // assignment rows themselves are kept as history, only their open rows
        // are closed out.
        for (DeliveryAssignment assignment
                : deliveryAssignmentRepository.findByOrderIdAndStatusInOrderByAssignedAtDesc(
                order.getId(), EnumSet.of(DeliveryAssignmentStatus.ASSIGNED,
                        DeliveryAssignmentStatus.STARTED))) {
            assignment.setStatus(DeliveryAssignmentStatus.CANCELLED);
            deliveryAssignmentRepository.save(assignment);
        }

        order.getItems().forEach(oi -> {
            Product product = oi.getProduct();
            product.setStockQuantity(product.getStockQuantity() + oi.getQuantity());
            productRepository.save(product);
        });
    }

    /**
     * Admin status transition. Admins drive the order up to READY_FOR_PICKUP
     * (confirm, start preparation, mark ready) and may cancel, but the two
     * hand-over steps — OUT_FOR_DELIVERY and DELIVERED — are deliberately
     * rejected here so only the assigned Delivery Boy can perform them.
     */
    public OrderDTO updateOrderStatus(Long orderId, OrderStatus newStatus) {
        return changeOrderStatus(orderId, newStatus, false);
    }

    /**
     * Delivery-boy-only transition path. Reached only through
     * {@link DeliveryService}, which first verifies the caller owns the open
     * assignment; the admin endpoint never calls this.
     */
    public OrderDTO applyDeliveryBoyStatusChange(Long orderId, OrderStatus newStatus) {
        return changeOrderStatus(orderId, newStatus, true);
    }

    private OrderDTO changeOrderStatus(Long orderId, OrderStatus newStatus, boolean deliveryBoyAction) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found"));

        if (newStatus == null) {
            throw new BadRequestException("Order status is required");
        }

        OrderStatus current = order.getStatus();

        // Re-applying the current status is a harmless no-op.
        if (current == newStatus) {
            return toDTO(order);
        }

        // Admin must NOT mark pickup or delivery; those belong to the assigned
        // Delivery Boy. Enforced in the service, not just the UI.
        if (!deliveryBoyAction
                && (newStatus == OrderStatus.OUT_FOR_DELIVERY || newStatus == OrderStatus.DELIVERED)) {
            throw new ConflictException(
                    "Only the assigned Delivery Boy can confirm pickup or mark this order as delivered.");
        }

        // Admin cancellation of PLACED / CONFIRMED / PREPARING /
        // READY_FOR_PICKUP / OUT_FOR_DELIVERY orders uses the same stock +
        // payment recovery as the customer cancel flow. Unlike a customer, an
        // admin may also cancel an order that is already out for delivery: a
        // delivery stuck because its assigned Delivery Boy account was removed
        // still has to be resolvable. The delivery boy action path never sends
        // CANCELLED, so this wider rule only ever applies to an admin.
        if (newStatus == OrderStatus.CANCELLED) {
            if (current == OrderStatus.DELIVERED) {
                throw new ConflictException("Delivered orders cannot be cancelled.");
            }
            if (current == OrderStatus.CANCELLED) {
                throw new ConflictException("Order is already cancelled.");
            }
            applyCancellation(order);
            return toDTO(order);
        }

        // Terminal states cannot be moved anywhere else.
        if (current == OrderStatus.DELIVERED) {
            throw new ConflictException("Delivered orders cannot be moved to another status.");
        }
        if (current == OrderStatus.CANCELLED) {
            throw new ConflictException("Order is already cancelled.");
        }

        OrderStatus required = previousStatusFor(newStatus);
        if (required == null || current != required) {
            String message = required != null
                    ? "Order must be " + required.name().replace('_', ' ') +
                            " before it can be marked as " + newStatus.name().replace('_', ' ') + "."
                    : "Order cannot be moved from " + current.name().replace('_', ' ') +
                            " to " + newStatus.name().replace('_', ' ') + ".";
            throw new ConflictException(message);
        }

        // PREPARING -> READY_FOR_PICKUP is a pure preparation milestone: the
        // store marks the parcel ready and only afterwards assigns the Delivery
        // Boy (the assignment carries the delivery date + slot). The transition
        // deliberately does NOT require an assignment here — the pickup action
        // itself enforces that an active Delivery Boy owns the order, so an
        // unassigned READY_FOR_PICKUP order simply stays in the Pending
        // Assignment column until the admin hands it over.

        // Payment status is deliberately independent of order status, but every
        // order must be PAID before it can be marked DELIVERED — for an admin
        // as well as for the assigned Delivery Boy. A COD order only becomes
        // PAID when the cash is explicitly collected ("Collect cash" / admin
        // "Mark payment received"); delivering never silently flips an unpaid
        // COD payment to PAID, it simply refuses until the money is recorded.
        // An online order is already PAID by the gateway by that point.
        if (newStatus == OrderStatus.DELIVERED && order.getPayment() != null
                && order.getPayment().getPaymentStatus() != PaymentStatus.PAID) {
            throw new ConflictException(order.getPayment().getPaymentMethod() == PaymentMethod.CASH_ON_DELIVERY
                    ? "Please collect the cash payment before completing delivery."
                    : "Payment for this order must be completed before it can be delivered.");
        }

        order.setStatus(newStatus);
        orderRepository.save(order);

        return toDTO(order);
    }

    /**
     * Counter-side cash collection for COD orders. Admin only: a delivery boy
     * collects through {@link DeliveryService#collectCash}, which additionally
     * verifies he is the assigned delivery boy for the order. Marking a payment
     * received never changes the order status.
     */
    public OrderDTO markPaymentReceived(Long orderId, String transactionRef) {
        User user = authService.getCurrentUser();
        if (user.getRole() != Role.ADMIN) {
            throw new UnauthorizedException("You do not have access to this order");
        }
        Order order = requireOrder(orderId);
        if (order.getPayment() != null && order.getPayment().getPaymentMethod() == PaymentMethod.ONLINE) {
            throw new ConflictException(
                    "Online payments are confirmed by the payment gateway, not marked manually.");
        }
        paymentService.markPaymentReceived(order, transactionRef);
        return toDTO(order);
    }

    /**
     * Finalises the result of an online payment reported by the payment gateway.
     * On success the payment moves PENDING/FAILED -> PAID and the order is
     * confirmed for fulfilment. On failure the payment moves PENDING -> FAILED
     * and the order stays unconfirmed (PLACED) until a retry succeeds.
     */
    public OrderDTO confirmOnlinePayment(Long orderId, boolean success, String transactionRef) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found"));

        User user = authService.getCurrentUser();
        boolean isOwner = user.getId().equals(order.getUserId());
        boolean isAdmin = "ADMIN".equals(user.getRole().name());
        if (!isOwner && !isAdmin) {
            throw new UnauthorizedException("You do not have access to this order");
        }

        if (order.getPayment() == null || order.getPayment().getPaymentMethod() != PaymentMethod.ONLINE) {
            throw new BadRequestException("Only online payment orders are confirmed by the gateway.");
        }
        if (order.getStatus() == OrderStatus.CANCELLED) {
            throw new ConflictException("This order was cancelled and cannot be paid.");
        }

        if (success) {
            paymentService.markOnlinePaid(order, transactionRef);
            // Confirm the order for fulfilment only after payment is confirmed.
            if (order.getStatus() == OrderStatus.PLACED) {
                order.setStatus(OrderStatus.CONFIRMED);
                orderRepository.save(order);
            }
        } else {
            paymentService.markOnlineFailed(order);
        }

        return toDTO(order);
    }

    private PaymentMethod parsePaymentMethod(String raw) {
        if ("ONLINE".equalsIgnoreCase(raw)) {
            return PaymentMethod.ONLINE;
        }
        if ("CASH_ON_DELIVERY".equalsIgnoreCase(raw)) {
            return PaymentMethod.CASH_ON_DELIVERY;
        }
        throw new BadRequestException(
                "Invalid payment method. Choose 'UPI / Online Payment' or 'Cash on Delivery'.");
    }

    private OrderStatus previousStatusFor(OrderStatus target) {
        for (Map.Entry<OrderStatus, OrderStatus> entry : NEXT_STATUS.entrySet()) {
            if (entry.getValue() == target) {
                return entry.getKey();
            }
        }
        return null;
    }

    /**
     * Admin order list. Carries the delivery block so the Orders page can show
     * the assigned delivery boy and the delivery timestamps without an extra
     * request per row. Customer-facing DTOs never include it.
     */
    public List<OrderDTO> adminSearch(OrderStatus status, String keyword) {
        User user = authService.getCurrentUser();
        if (user.getRole() != Role.ADMIN) {
            throw new UnauthorizedException("You do not have access to these orders");
        }
        List<Order> orders = orderRepository.search(status, keyword);
        if (orders.isEmpty()) {
            return List.of();
        }
        Map<Long, DeliveryInfoDTO> delivery = deliveryInfoMapper.buildAll(orders, null);
        return orders.stream().map(order -> {
            OrderDTO dto = toDTO(order);
            dto.setDelivery(delivery.get(order.getId()));
            return dto;
        }).collect(Collectors.toList());
    }

    private Order requireOrder(Long orderId) {
        return orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order not found"));
    }

    private void validateStock(List<CartItem> items) {
        for (CartItem item : items) {
            Product product = item.getProduct();
            if (!product.getAvailable()) {
                throw new BadRequestException(product.getName() + " is no longer available");
            }
            if (item.getQuantity() > product.getStockQuantity()) {
                throw new StockException("Only " + product.getStockQuantity() + " KG of " +
                        product.getName() + " available in stock");
            }
        }
    }

    private BigdecimalHelper calculateTotals(User user, List<CartItem> items, String couponCode) {
        BigDecimal subtotal = BigDecimal.ZERO;
        BigDecimal discount = BigDecimal.ZERO;

        for (CartItem item : items) {
            // The product is already materialised on the cart item (the DBRef is
            // read for its price), so no extra lookup is needed here.
            Product product = item.getProduct();
            if (product == null || product.getPricePerKg() == null) {
                throw new ResourceNotFoundException("Product not found");
            }
            BigDecimal originalPrice = product.getPricePerKg();
            BigDecimal lineOriginal = originalPrice.multiply(BigDecimal.valueOf(item.getQuantity()));
            subtotal = subtotal.add(lineOriginal);
            discount = discount.add(lineOriginal.subtract(item.getSubtotal()));
        }

        BigDecimal couponDiscount = cartService.calculateCouponDiscount(user, items, couponCode);
        discount = discount.add(couponDiscount);

        BigDecimal afterCoupon = subtotal.subtract(discount);
        if (afterCoupon.compareTo(BigDecimal.ZERO) < 0) {
            afterCoupon = BigDecimal.ZERO;
        }
        BigDecimal deliveryCharge = deliveryChargeFor(afterCoupon);
        BigDecimal tax = afterCoupon.multiply(TAX_RATE).setScale(2, RoundingMode.HALF_UP);
        BigDecimal grandTotal = afterCoupon.add(deliveryCharge).add(tax);

        BigdecimalHelper helper = new BigdecimalHelper();
        helper.subtotal = subtotal;
        helper.discount = discount;
        helper.deliveryCharge = deliveryCharge;
        helper.tax = tax;
        helper.grandTotal = grandTotal;
        return helper;
    }

    private BigDecimal deliveryChargeFor(BigDecimal subtotal) {
        if (subtotal.compareTo(FREE_DELIVERY_THRESHOLD) >= 0) {
            return BigDecimal.ZERO;
        }
        return DELIVERY_CHARGE;
    }

    private static final SecureRandom RANDOM = new SecureRandom();

    private String generateOrderNumber() {
        DateTimeFormatter dateFormatter = DateTimeFormatter.ofPattern("yyyyMMdd");
        String datePart = LocalDateTime.now().format(dateFormatter);

        int attempt = 0;
        while (true) {
            int randomSeq = 1000 + RANDOM.nextInt(9000);
            String candidate = "FM-" + datePart + "-" + randomSeq;
            if (!orderRepository.existsByOrderNumber(candidate)) {
                return candidate;
            }
            if (++attempt > 20) {
                throw new IllegalStateException("Could not generate a unique order number");
            }
        }
    }

    public OrderDTO toDTO(Order order) {
        OrderDTO dto = new OrderDTO();
        dto.setId(order.getId());
        dto.setOrderNumber(order.getOrderNumber());
        dto.setCustomerName(order.getCustomerName());
        dto.setCustomerPhone(order.getCustomerPhone());
        dto.setStatus(order.getStatus().name());
        dto.setSubtotal(order.getSubtotal());
        dto.setDiscountAmount(order.getDiscountAmount());
        dto.setDeliveryCharge(order.getDeliveryCharge());
        dto.setTax(order.getTax());
        dto.setGrandTotal(order.getGrandTotal());
        dto.setDeliverySlot(order.getDeliverySlot());
        dto.setDeliveryDoor(order.getDeliveryDoor());
        dto.setDeliveryStreet(order.getDeliveryStreet());
        dto.setDeliveryArea(order.getDeliveryArea());
        dto.setDeliveryCity(order.getDeliveryCity());
        dto.setDeliveryState(order.getDeliveryState());
        dto.setDeliveryPincode(order.getDeliveryPincode());
        dto.setNotes(order.getNotes());
        dto.setCancellationReason(order.getCancellationReason());
        dto.setPaymentMethod(order.getPayment() != null ? order.getPayment().getPaymentMethod().name() : null);
        dto.setPaymentChannel(order.getPayment() != null ? order.getPayment().getPaymentChannel() : null);
        dto.setPaymentStatus(order.getPayment() != null ? order.getPayment().getPaymentStatus().name() : null);
        dto.setPaidAt(order.getPayment() != null ? order.getPayment().getPaidAt() : null);
        dto.setTransactionRef(order.getPayment() != null ? order.getPayment().getTransactionRef() : null);
        dto.setPaidAmount(order.getPayment() != null && order.getPayment().getPaymentStatus() == PaymentStatus.PAID
                ? order.getPayment().getAmount() : null);
        dto.setCreatedAt(order.getCreatedAt());
        dto.setUpdatedAt(order.getUpdatedAt());

        List<OrderLineDTO> lines = new ArrayList<>();
        if (order.getItems() != null) {
            for (OrderItem oi : order.getItems()) {
                OrderLineDTO line = new OrderLineDTO();
                line.setId(oi.getId());
                line.setProductId(oi.getProductId());
                line.setProductName(oi.getProductName());
                line.setProductImage(oi.getProduct() != null ? oi.getProduct().getImageUrl() : null);
                line.setCategoryName(oi.getProduct() != null && oi.getProduct().getCategory() != null
                        ? oi.getProduct().getCategory().getName() : null);
                line.setUnit(oi.getProduct() != null && oi.getProduct().getUnit() != null
                        ? oi.getProduct().getUnit() : "KG");
                line.setQuantity(oi.getQuantity());
                line.setCuttingOption(oi.getCuttingOption());
                line.setPricePerKg(oi.getPricePerKg());
                line.setSubtotal(oi.getSubtotal());
                lines.add(line);
            }
        }
        dto.setItems(lines);
        return dto;
    }

    // Billable totals helper
    private static class BigdecimalHelper {
        BigDecimal subtotal;
        BigDecimal discount;
        BigDecimal deliveryCharge;
        BigDecimal tax;
        BigDecimal grandTotal;
    }
}

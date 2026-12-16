package com.freshmeat.service;

import com.freshmeat.dto.AddCartItemRequest;
import com.freshmeat.dto.CartDTO;
import com.freshmeat.dto.CartItemDTO;
import com.freshmeat.dto.UpdateCartItemRequest;
import com.freshmeat.entity.Cart;
import com.freshmeat.entity.CartItem;
import com.freshmeat.entity.Offer;
import com.freshmeat.entity.Product;
import com.freshmeat.entity.User;
import com.freshmeat.enums.CuttingOption;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.ResourceNotFoundException;
import com.freshmeat.exception.StockException;
import com.freshmeat.repository.CartItemRepository;
import com.freshmeat.repository.CartRepository;
import com.freshmeat.repository.OfferRepository;
import com.freshmeat.repository.ProductRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

@Service
public class CartService {

    @Autowired
    private CartRepository cartRepository;

    @Autowired
    private CartItemRepository cartItemRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private AuthService authService;

    @Autowired
    private ProductService productService;

    @Autowired
    private OfferRepository offerRepository;

    private static final BigDecimal DELIVERY_CHARGE = new BigDecimal("40");
    private static final BigDecimal FREE_DELIVERY_THRESHOLD = new BigDecimal("499");

    private Cart getOrCreateCart(User user) {
        return cartRepository.findByUserId(user.getId()).orElseGet(() -> {
            Cart cart = new Cart();
            cart.setUser(user);
            return cartRepository.save(cart);
        });
    }

    public CartDTO getCart() {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);

        List<CartItem> entities = cartItemRepository.findByCartIdOrderByCreatedAtAsc(cart.getId());
        List<CartItemDTO> items = entities.stream().map(this::toDTO).collect(Collectors.toList());

        CartDTO dto = new CartDTO();
        dto.setCartId(cart.getId());
        dto.setItems(items);
        dto.setTotalItems(items.stream().mapToInt(CartItemDTO::getQuantity).sum());
        dto.setFreeDeliveryThreshold(FREE_DELIVERY_THRESHOLD);

        BigDecimal originalSubtotal = items.stream()
                .map(i -> i.getUnitPrice().multiply(BigDecimal.valueOf(i.getQuantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal productDiscount = items.stream()
                .map(i -> i.getUnitPrice().subtract(i.getEffectiveUnitPrice())
                        .multiply(BigDecimal.valueOf(i.getQuantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal discountedSubtotal = originalSubtotal.subtract(productDiscount);
        BigDecimal couponDiscount = BigDecimal.ZERO;
        String activeCouponCode = null;

        if (cart.getAppliedCouponCode() != null && !cart.getAppliedCouponCode().isBlank() && !entities.isEmpty()) {
            Offer offer = findValidOfferByCode(cart.getAppliedCouponCode());
            if (offer != null) {
                BigDecimal eligible = calculateEligibleSubtotal(entities, offer);
                if (eligible.compareTo(BigDecimal.ZERO) > 0 && offer.getDiscountPercent() != null) {
                    couponDiscount = eligible.multiply(offer.getDiscountPercent())
                            .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
                    if (couponDiscount.compareTo(discountedSubtotal) > 0) {
                        couponDiscount = discountedSubtotal;
                    }
                    activeCouponCode = offer.getCode();
                }
            }
            if (activeCouponCode == null) {
                cart.setAppliedCouponCode(null);
                cartRepository.save(cart);
            }
        } else if (entities.isEmpty() && cart.getAppliedCouponCode() != null) {
            cart.setAppliedCouponCode(null);
            cartRepository.save(cart);
        }

        BigDecimal afterCoupon = discountedSubtotal.subtract(couponDiscount);
        if (afterCoupon.compareTo(BigDecimal.ZERO) < 0) {
            afterCoupon = BigDecimal.ZERO;
        }
        BigDecimal deliveryCharge = entities.isEmpty() ? BigDecimal.ZERO : deliveryChargeFor(afterCoupon);
        boolean qualifiesFreeDelivery = !entities.isEmpty() && deliveryCharge.compareTo(BigDecimal.ZERO) == 0;
        BigDecimal grandTotal = afterCoupon.add(deliveryCharge);
        BigDecimal deliverySavings = qualifiesFreeDelivery ? DELIVERY_CHARGE : BigDecimal.ZERO;
        BigDecimal totalSavings = productDiscount.add(couponDiscount).add(deliverySavings);

        dto.setSubtotal(originalSubtotal);
        dto.setDiscount(productDiscount);
        dto.setCouponCode(activeCouponCode);
        dto.setCouponDiscount(couponDiscount);
        dto.setDeliveryCharge(deliveryCharge);
        dto.setQualifiesFreeDelivery(qualifiesFreeDelivery);
        dto.setTotalSavings(totalSavings);
        dto.setGrandTotal(grandTotal);
        return dto;
    }

    public CartDTO applyCoupon(String code) {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);
        List<CartItem> entities = cartItemRepository.findByCartIdOrderByCreatedAtAsc(cart.getId());
        if (entities.isEmpty()) {
            throw new BadRequestException("Add items to your cart before applying a coupon.");
        }
        if (code == null || code.isBlank()) {
            throw new BadRequestException("Please enter a coupon code.");
        }
        String normalized = code.trim();
        Offer offer = findValidOfferByCode(normalized);
        if (offer == null) {
            throw new BadRequestException("Invalid or expired coupon code.");
        }
        BigDecimal eligible = calculateEligibleSubtotal(entities, offer);
        if (eligible.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BadRequestException("This coupon is not applicable to the items in your cart.");
        }
        cart.setAppliedCouponCode(offer.getCode());
        cartRepository.save(cart);
        return getCart();
    }

    public CartDTO removeCoupon() {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);
        cart.setAppliedCouponCode(null);
        cartRepository.save(cart);
        return getCart();
    }
    public CartDTO addItem(AddCartItemRequest request) {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);

        Product product = productRepository.findById(request.getProductId())
                .orElseThrow(() -> new ResourceNotFoundException("Product not found"));

        if (!product.getAvailable()) {
            throw new BadRequestException("Product is not available");
        }

        int qty = request.getQuantity() == null ? 1 : request.getQuantity();
        if (qty < product.getMinOrderQty()) {
            throw new BadRequestException("Minimum order quantity is " + product.getMinOrderQty() + " KG");
        }
        if (qty > product.getStockQuantity()) {
            throw new StockException("Only " + product.getStockQuantity() + " KG available in stock");
        }

        String cutting = request.getCuttingOption();
        if (cutting == null || cutting.isBlank()) {
            cutting = product.getCuttingOptions().isEmpty() ? CuttingOption.WHOLE.name() : product.getCuttingOptions().get(0);
        } else if (product.getCuttingOptions().isEmpty() && CuttingOption.WHOLE.name().equalsIgnoreCase(cutting)) {
            // Products without cutting options still carry the WHOLE default on
            // stored order items; "buy again" replays it, so accept it instead
            // of throwing "This product does not support cutting options".
            cutting = CuttingOption.WHOLE.name();
        } else {
            validateCutting(product, cutting);
        }

        BigDecimal unitPrice = productService.effectivePrice(product);
        final String finalCutting = cutting;

        CartItem existing = cartItemRepository.findByCartIdAndProductId(cart.getId(), product.getId())
                .filter(ci -> finalCutting.equals(ci.getCuttingOption()))
                .orElse(null);

        if (existing != null) {
            int newQty = existing.getQuantity() + qty;
            if (newQty > product.getStockQuantity()) {
                throw new StockException("Only " + product.getStockQuantity() + " KG available in stock");
            }
            existing.setQuantity(newQty);
            existing.setSubtotal(unitPrice.multiply(BigDecimal.valueOf(newQty)));
            cartItemRepository.save(existing);
        } else {
            CartItem item = new CartItem();
            item.setCartId(cart.getId());
            item.setProduct(product);
            item.setQuantity(qty);
            item.setCuttingOption(cutting);
            item.setUnitPrice(unitPrice);
            item.setSubtotal(unitPrice.multiply(BigDecimal.valueOf(qty)));
            cartItemRepository.save(item);
        }

        return getCart();
    }
    public CartDTO updateItem(Long itemId, UpdateCartItemRequest request) {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);

        CartItem item = cartItemRepository.findByCartIdAndId(cart.getId(), itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Cart item not found"));

        Product product = item.getProduct();

        if (request.getQuantity() != null) {
            if (request.getQuantity() <= 0) {
                cartItemRepository.delete(item);
                return getCart();
            }
            if (request.getQuantity() < product.getMinOrderQty()) {
                throw new BadRequestException("Minimum order quantity is " + product.getMinOrderQty() + " KG");
            }
            if (request.getQuantity() > product.getStockQuantity()) {
                throw new StockException("Only " + product.getStockQuantity() + " KG available in stock");
            }
            item.setQuantity(request.getQuantity());
        }

        if (request.getCuttingOption() != null && !request.getCuttingOption().isBlank()) {
            validateCutting(product, request.getCuttingOption());
            item.setCuttingOption(request.getCuttingOption());
        }

        item.setSubtotal(item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity())));
        cartItemRepository.save(item);

        return getCart();
    }
    public void removeItem(Long itemId) {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);
        CartItem item = cartItemRepository.findByCartIdAndId(cart.getId(), itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Cart item not found"));
        cartItemRepository.delete(item);
    }
    public void clearCart() {
        User user = authService.getCurrentUser();
        Cart cart = getOrCreateCart(user);
        cartItemRepository.deleteByCartId(cart.getId());
        if (cart.getAppliedCouponCode() != null) {
            cart.setAppliedCouponCode(null);
            cartRepository.save(cart);
        }
    }

    private Offer findValidOfferByCode(String code) {
        LocalDate today = LocalDate.now();
        return offerRepository.findByActiveTrueOrderByCreatedAtDesc().stream()
                .filter(o -> o.getCode() != null && o.getCode().trim().equalsIgnoreCase(code.trim()))
                .filter(o -> o.getStartDate() == null || !today.isBefore(o.getStartDate()))
                .filter(o -> o.getEndDate() == null || !today.isAfter(o.getEndDate()))
                .findFirst()
                .orElse(null);
    }

    private BigDecimal calculateEligibleSubtotal(List<CartItem> items, Offer offer) {
        BigDecimal sum = BigDecimal.ZERO;
        for (CartItem item : items) {
            Product product = item.getProduct();
            if (product == null) continue;
            boolean matchesProduct = offer.getProductId() == null || offer.getProductId().equals(product.getId());
            Long catId = product.getCategory() != null ? product.getCategory().getId() : product.getCategoryId();
            boolean matchesCategory = offer.getCategoryId() == null || offer.getCategoryId().equals(catId);
            if (matchesProduct && matchesCategory) {
                BigDecimal line = productService.effectivePrice(product)
                        .multiply(BigDecimal.valueOf(item.getQuantity()));
                sum = sum.add(line);
            }
        }
        return sum;
    }

    public List<CartItem> getActiveCartItems(User user) {
        Cart cart = getOrCreateCart(user);
        return cartItemRepository.findByCartIdOrderByCreatedAtAsc(cart.getId());
    }

    public BigDecimal calculateCouponDiscount(User user, List<CartItem> items, String couponCodeOverride) {
        if (items == null || items.isEmpty()) {
            return BigDecimal.ZERO;
        }
        Cart cart = getOrCreateCart(user);
        String code = (couponCodeOverride != null && !couponCodeOverride.isBlank())
                ? couponCodeOverride
                : cart.getAppliedCouponCode();
        if (code == null || code.isBlank()) {
            return BigDecimal.ZERO;
        }
        Offer offer = findValidOfferByCode(code);
        if (offer == null || offer.getDiscountPercent() == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal discountedSubtotal = items.stream()
                .map(i -> productService.effectivePrice(i.getProduct()).multiply(BigDecimal.valueOf(i.getQuantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal eligible = calculateEligibleSubtotal(items, offer);
        if (eligible.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal couponDiscount = eligible.multiply(offer.getDiscountPercent())
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        return couponDiscount.compareTo(discountedSubtotal) > 0 ? discountedSubtotal : couponDiscount;
    }

    public void clearAppliedCoupon(User user) {
        Cart cart = getOrCreateCart(user);
        if (cart.getAppliedCouponCode() != null) {
            cart.setAppliedCouponCode(null);
            cartRepository.save(cart);
        }
    }

    private void validateCutting(Product product, String cutting) {
        if (product.getCuttingOptions().isEmpty()) {
            throw new BadRequestException("This product does not support cutting options");
        }
        boolean valid = product.getCuttingOptions().stream()
                .anyMatch(option -> option.equalsIgnoreCase(cutting));
        if (!valid) {
            throw new BadRequestException("Invalid cutting option: " + cutting);
        }
    }

    private BigDecimal deliveryChargeFor(BigDecimal discountedSubtotal) {
        if (discountedSubtotal.compareTo(FREE_DELIVERY_THRESHOLD) >= 0) {
            return BigDecimal.ZERO;
        }
        return DELIVERY_CHARGE;
    }

    private CartItemDTO toDTO(CartItem item) {
        Product product = item.getProduct();
        CartItemDTO dto = new CartItemDTO();
        dto.setId(item.getId());
        dto.setProductId(item.getProductId() != null ? item.getProductId() : product.getId());
        dto.setProductName(product.getName());
        dto.setProductImage(product.getImageUrl());
        dto.setCategoryName(product.getCategory() != null ? product.getCategory().getName() : "");
        dto.setQuantity(item.getQuantity());
        dto.setCuttingOption(item.getCuttingOption());
        dto.setUnit(product.getUnit() != null ? product.getUnit() : "KG");
        dto.setDiscountPercent(product.getDiscountPercent());
        dto.setUnitPrice(product.getPricePerKg());
        dto.setEffectiveUnitPrice(productService.effectivePrice(product));
        dto.setSubtotal(productService.effectivePrice(product).multiply(BigDecimal.valueOf(item.getQuantity())));
        dto.setAvailableStock(product.getStockQuantity());
        dto.setMinOrderQty(product.getMinOrderQty());
        dto.setAvailable(product.getAvailable());
        return dto;
    }
}

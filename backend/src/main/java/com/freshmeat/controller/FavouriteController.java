package com.freshmeat.controller;

import com.freshmeat.dto.ProductDTO;
import com.freshmeat.entity.CustomerFavourite;
import com.freshmeat.entity.User;
import com.freshmeat.exception.ApiResponse;
import com.freshmeat.exception.ResourceNotFoundException;
import com.freshmeat.repository.CustomerFavouriteRepository;
import com.freshmeat.repository.ProductRepository;
import com.freshmeat.service.AuthService;
import com.freshmeat.service.ProductService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/favourites")
public class FavouriteController {

    @Autowired
    private CustomerFavouriteRepository favouriteRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private ProductService productService;

    @Autowired
    private AuthService authService;

    @GetMapping
    public ResponseEntity<ApiResponse<List<ProductDTO>>> getMyFavourites() {
        User user = authService.getCurrentUser();
        List<CustomerFavourite> favs = favouriteRepository.findByUserIdOrderByCreatedAtDesc(user.getId());
        List<ProductDTO> products = new ArrayList<>();
        for (CustomerFavourite fav : favs) {
            productRepository.findById(fav.getProductId())
                    .map(productService::toDTO)
                    .ifPresent(products::add);
        }
        return ResponseEntity.ok(ApiResponse.ok(products));
    }

    @PostMapping("/{productId}")
    public ResponseEntity<ApiResponse<ProductDTO>> addFavourite(@PathVariable Long productId) {
        User user = authService.getCurrentUser();
        var product = productRepository.findById(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Product not found"));
        if (favouriteRepository.findByUserIdAndProductId(user.getId(), productId).isEmpty()) {
            CustomerFavourite fav = new CustomerFavourite();
            fav.setUserId(user.getId());
            fav.setProductId(productId);
            favouriteRepository.save(fav);
        }
        return ResponseEntity.ok(ApiResponse.ok("Added to favourites", productService.toDTO(product)));
    }

    @DeleteMapping("/{productId}")
    public ResponseEntity<ApiResponse<Void>> removeFavourite(@PathVariable Long productId) {
        User user = authService.getCurrentUser();
        favouriteRepository.deleteByUserIdAndProductId(user.getId(), productId);
        return ResponseEntity.ok(ApiResponse.ok("Removed from favourites", null));
    }
}

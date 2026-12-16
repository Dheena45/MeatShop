package com.freshmeat.repository;

import com.freshmeat.entity.CustomerFavourite;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface CustomerFavouriteRepository extends MongoRepository<CustomerFavourite, Long> {

    List<CustomerFavourite> findByUserIdOrderByCreatedAtDesc(Long userId);

    Optional<CustomerFavourite> findByUserIdAndProductId(Long userId, Long productId);

    void deleteByUserIdAndProductId(Long userId, Long productId);
}

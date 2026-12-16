package com.freshmeat.repository;

import com.freshmeat.entity.PaymentSession;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface PaymentSessionRepository extends MongoRepository<PaymentSession, Long> {

    Optional<PaymentSession> findBySessionToken(String sessionToken);

    Optional<PaymentSession> findByUserIdAndIdempotencyKey(Long userId, String idempotencyKey);

    List<PaymentSession> findByUserIdOrderByCreatedAtDesc(Long userId);
}

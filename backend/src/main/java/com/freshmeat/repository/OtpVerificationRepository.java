package com.freshmeat.repository;

import com.freshmeat.entity.OtpVerification;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Optional;

public interface OtpVerificationRepository extends MongoRepository<OtpVerification, Long> {

    Optional<OtpVerification> findTopByMobileNumberAndPurposeOrderByCreatedAtDesc(String mobileNumber, String purpose);

    void deleteByMobileNumberAndPurpose(String mobileNumber, String purpose);
}

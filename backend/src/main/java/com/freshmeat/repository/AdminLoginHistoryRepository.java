package com.freshmeat.repository;

import com.freshmeat.entity.AdminLoginHistory;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface AdminLoginHistoryRepository extends MongoRepository<AdminLoginHistory, Long> {

    List<AdminLoginHistory> findTop50ByAdminIdOrderByLoginTimestampDesc(Long adminId);

    List<AdminLoginHistory> findTop50ByOrderByLoginTimestampDesc();
}

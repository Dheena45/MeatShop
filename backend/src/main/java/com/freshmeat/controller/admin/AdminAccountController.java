package com.freshmeat.controller.admin;

import com.freshmeat.dto.AdminAccountDTO;
import com.freshmeat.dto.AdminLoginHistoryDTO;
import com.freshmeat.exception.ApiResponse;
import com.freshmeat.service.AdminAccountService;
import com.freshmeat.util.ClientInfoParser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/admin/account")
@PreAuthorize("hasRole('ADMIN')")
public class AdminAccountController {

    private final AdminAccountService adminAccountService;

    public AdminAccountController(AdminAccountService adminAccountService) {
        this.adminAccountService = adminAccountService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<AdminAccountDTO>> getAccount() {
        return ResponseEntity.ok(ApiResponse.ok(adminAccountService.getAccountDetails()));
    }

    @PutMapping("/name")
    public ResponseEntity<ApiResponse<AdminAccountDTO>> updateName(@Valid @RequestBody UpdateNameRequest request) {
        AdminAccountDTO updated = adminAccountService.updateAdminName(request.getName());
        return ResponseEntity.ok(ApiResponse.ok("Admin name updated successfully.", updated));
    }

    @PostMapping("/email/initiate")
    public ResponseEntity<ApiResponse<Void>> initiateEmailChange(
            @Valid @RequestBody InitiateEmailChangeRequest request,
            HttpServletRequest httpRequest) {
        adminAccountService.initiateEmailChange(
                request.getCurrentPassword(),
                request.getNewEmail(),
                ClientInfoParser.extractClientIp(httpRequest));
        return ResponseEntity.ok(ApiResponse.ok("Verification OTP sent to " + request.getNewEmail().trim().toLowerCase(), null));
    }

    @PostMapping("/email/verify")
    public ResponseEntity<ApiResponse<AdminAccountDTO>> verifyEmailChange(
            @Valid @RequestBody VerifyEmailChangeRequest request) {
        AdminAccountDTO updated = adminAccountService.verifyEmailChange(request.getNewEmail(), request.getOtp());
        return ResponseEntity.ok(ApiResponse.ok(
                "Admin email updated successfully. Please sign in again with your new email.", updated));
    }

    @PutMapping("/password")
    public ResponseEntity<ApiResponse<Void>> changePassword(@Valid @RequestBody ChangeAdminPasswordRequest request) {
        adminAccountService.changePassword(
                request.getCurrentPassword(),
                request.getNewPassword(),
                request.getConfirmPassword());
        return ResponseEntity.ok(ApiResponse.ok(
                "Password changed successfully. All existing sessions have been revoked. Please sign in again.", null));
    }

    @GetMapping("/login-history")
    public ResponseEntity<ApiResponse<List<AdminLoginHistoryDTO>>> getLoginHistory() {
        return ResponseEntity.ok(ApiResponse.ok(adminAccountService.getLoginHistory()));
    }

    @PostMapping("/logout-all")
    public ResponseEntity<ApiResponse<Void>> logoutAllDevices() {
        adminAccountService.logoutAllDevices();
        return ResponseEntity.ok(ApiResponse.ok(
                "Logged out from all devices. Please sign in again.", null));
    }

    @Data
    public static class UpdateNameRequest {
        @NotBlank(message = "Admin name is required")
        @Size(min = 2, max = 100, message = "Admin name must be between 2 and 100 characters")
        private String name;
    }

    @Data
    public static class InitiateEmailChangeRequest {
        @NotBlank(message = "Current password is required")
        private String currentPassword;

        @NotBlank(message = "New email is required")
        @Email(message = "Please enter a valid email address")
        private String newEmail;
    }

    @Data
    public static class VerifyEmailChangeRequest {
        @NotBlank(message = "New email is required")
        @Email(message = "Please enter a valid email address")
        private String newEmail;

        @NotBlank(message = "Verification OTP is required")
        private String otp;
    }

    @Data
    public static class ChangeAdminPasswordRequest {
        @NotBlank(message = "Current password is required")
        private String currentPassword;

        @NotBlank(message = "New password is required")
        private String newPassword;

        @NotBlank(message = "Confirm password is required")
        private String confirmPassword;
    }
}

package com.freshmeat.controller;

import com.freshmeat.dto.AuthRequest;
import com.freshmeat.dto.AuthResponse;
import com.freshmeat.dto.ForgotPasswordRequest;
import com.freshmeat.dto.ResendOtpRequest;
import com.freshmeat.dto.ResetPasswordRequest;
import com.freshmeat.dto.SendOtpRequest;
import com.freshmeat.dto.SendOtpResponse;
import com.freshmeat.dto.VerifyOtpRequest;
import com.freshmeat.exception.ApiResponse;
import com.freshmeat.security.JwtAuthFilter;
import com.freshmeat.service.AuthService;
import com.freshmeat.util.ClientInfoParser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    @Autowired
    private AuthService authService;

    @Value("${app.jwt.expiration:86400000}")
    private long jwtExpirationMs;

    @Value("${app.cookie.secure:false}")
    private boolean cookieSecure;

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AuthResponse>> login(
            @Valid @RequestBody AuthRequest request,
            HttpServletRequest httpRequest) {
        AuthResponse response = authService.login(request, extractClientIp(httpRequest));
        return ResponseEntity.ok(ApiResponse.ok("Login successful", response));
    }

    @PostMapping("/admin/login")
    public ResponseEntity<ApiResponse<AuthResponse>> adminLogin(
            @Valid @RequestBody AuthRequest request,
            HttpServletRequest httpRequest) {
        AuthResponse response = authService.adminLogin(
                request,
                ClientInfoParser.extractClientIp(httpRequest),
                httpRequest.getHeader("User-Agent"));
        return ResponseEntity.ok(ApiResponse.ok("Login successful", response));
    }

    @PostMapping("/customer/send-otp")
    public ResponseEntity<ApiResponse<SendOtpResponse>> sendCustomerOtp(
            @Valid @RequestBody SendOtpRequest request,
            HttpServletRequest httpRequest) {
        SendOtpResponse response = authService.sendCustomerOtp(
                request.getMobileNumber(),
                extractClientIp(httpRequest));
        return ResponseEntity.ok(ApiResponse.ok(response.getMessage(), response));
    }

    @PostMapping("/customer/verify-otp")
    public ResponseEntity<ApiResponse<AuthResponse>> verifyCustomerOtp(
            @Valid @RequestBody VerifyOtpRequest request,
            HttpServletResponse httpResponse) {
        AuthResponse response = authService.verifyCustomerOtp(
                request.getMobileNumber(),
                request.getOtp());
        addCustomerSessionCookie(httpResponse, response.getToken());
        return ResponseEntity.ok(ApiResponse.ok("Login successful", response));
    }

    @PostMapping("/customer/resend-otp")
    public ResponseEntity<ApiResponse<SendOtpResponse>> resendOtp(
            @Valid @RequestBody ResendOtpRequest request,
            HttpServletRequest httpRequest) {
        SendOtpResponse response = authService.resendCustomerOtp(
                request.getMobileNumber(),
                request.getPurpose(),
                extractClientIp(httpRequest));
        return ResponseEntity.ok(ApiResponse.ok(response.getMessage(), response));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(HttpServletResponse httpResponse) {
        clearCustomerSessionCookie(httpResponse);
        return ResponseEntity.ok(ApiResponse.ok("Logged out successfully", null));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<Void>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        authService.forgotPassword(request.getEmail());
        return ResponseEntity.ok(ApiResponse.<Void>ok(
                "If an account exists for this email, a password reset link has been sent.", null));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<Void>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request.getToken(), request.getNewPassword());
        return ResponseEntity.ok(ApiResponse.<Void>ok(
                "Password reset successfully. Please login with your new password.", null));
    }

    private void addCustomerSessionCookie(HttpServletResponse response, String token) {
        ResponseCookie cookie = ResponseCookie.from(JwtAuthFilter.CUSTOMER_SESSION_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .maxAge(Math.max(60L, jwtExpirationMs / 1000L))
                .sameSite("Lax")
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private void clearCustomerSessionCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(JwtAuthFilter.CUSTOMER_SESSION_COOKIE, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .maxAge(0)
                .sameSite("Lax")
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}

package com.freshmeat.util;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Extracts sanitized client IP, device type, and browser name from HTTP requests.
 */
public final class ClientInfoParser {

    private ClientInfoParser() {
    }

    public static String extractClientIp(HttpServletRequest request) {
        if (request == null) {
            return "unknown";
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        String remote = request.getRemoteAddr();
        return (remote == null || remote.isBlank()) ? "unknown" : remote;
    }

    public static String parseDevice(String userAgent) {
        if (userAgent == null || userAgent.isBlank()) {
            return "Unknown Device";
        }
        String ua = userAgent.toLowerCase();
        if (ua.contains("iphone")) {
            return "iPhone (iOS)";
        }
        if (ua.contains("ipad")) {
            return "iPad (iPadOS)";
        }
        if (ua.contains("android")) {
            return ua.contains("mobile") ? "Android Mobile" : "Android Tablet";
        }
        if (ua.contains("windows")) {
            return "Windows PC";
        }
        if (ua.contains("macintosh") || ua.contains("mac os x")) {
            return "Mac";
        }
        if (ua.contains("linux")) {
            return "Linux PC";
        }
        if (ua.contains("postman") || ua.contains("curl") || ua.contains("http")) {
            return "API Client";
        }
        return "Unknown Device";
    }

    public static String parseBrowser(String userAgent) {
        if (userAgent == null || userAgent.isBlank()) {
            return "Unknown Browser";
        }
        String ua = userAgent.toLowerCase();
        if (ua.contains("edg/")) {
            return "Microsoft Edge";
        }
        if (ua.contains("opr/") || ua.contains("opera")) {
            return "Opera";
        }
        if (ua.contains("chrome/") && !ua.contains("edg/")) {
            return "Google Chrome";
        }
        if (ua.contains("firefox/")) {
            return "Mozilla Firefox";
        }
        if (ua.contains("safari/") && !ua.contains("chrome/")) {
            return "Apple Safari";
        }
        if (ua.contains("postman")) {
            return "Postman";
        }
        if (ua.contains("curl")) {
            return "cURL";
        }
        return "Unknown Browser";
    }
}

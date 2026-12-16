package com.freshmeat.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.freshmeat.dto.ReverseGeocodeDTO;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.ServiceUnavailableException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;

/**
 * Reverse-geocodes GPS coordinates using Google Maps Geocoding API (when configured)
 * or OpenStreetMap Nominatim. Never fabricates fake addresses on failure.
 */
@Slf4j
@Service
public class GeocodingService {

    @Value("${app.geocoding.provider:nominatim}")
    private String provider;

    @Value("${app.geocoding.google-api-key:}")
    private String googleApiKey;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .build();

    public ReverseGeocodeDTO reverseGeocode(double lat, double lon) {
        if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
            throw new BadRequestException("Invalid GPS coordinates.");
        }

        if ("google".equalsIgnoreCase(provider != null ? provider.trim() : "")
                && googleApiKey != null && !googleApiKey.isBlank()) {
            return reverseViaGoogle(lat, lon);
        }
        return reverseViaNominatim(lat, lon);
    }

    private ReverseGeocodeDTO reverseViaNominatim(double lat, double lon) {
        String url = String.format(Locale.US,
                "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=%.7f&lon=%.7f&addressdetails=1",
                lat, lon);
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(10))
                .header("User-Agent", "FreshMeat/1.0 (freshmeat-app)")
                .header("Accept", "application/json")
                .GET()
                .build();
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ServiceUnavailableException("Unable to detect address from coordinates right now.");
            }
            JsonNode root = objectMapper.readTree(response.body());
            JsonNode addr = root.path("address");
            if (addr.isMissingNode() || addr.isNull()) {
                throw new ServiceUnavailableException("No address found for your current coordinates.");
            }
            String city = firstNonBlank(
                    addr.path("city").asText(""),
                    addr.path("town").asText(""),
                    addr.path("village").asText(""),
                    addr.path("state_district").asText(""),
                    addr.path("county").asText(""));
            String area = firstNonBlank(
                    addr.path("suburb").asText(""),
                    addr.path("neighbourhood").asText(""),
                    addr.path("city_district").asText(""),
                    addr.path("quarter").asText(""),
                    addr.path("locality").asText(""));
            String street = firstNonBlank(
                    addr.path("road").asText(""),
                    addr.path("pedestrian").asText(""),
                    addr.path("residential").asText(""),
                    area);
            String state = addr.path("state").asText("");
            String rawPin = addr.path("postcode").asText("").replaceAll("[^0-9]", "");
            String pincode = rawPin.length() >= 6 ? rawPin.substring(0, 6) : "";
            String formatted = root.path("display_name").asText("");

            if (city.isBlank() && area.isBlank() && street.isBlank()) {
                throw new ServiceUnavailableException("No readable address found at this location.");
            }

            return new ReverseGeocodeDTO(city, state, area, street, pincode, formatted, lat, lon, "nominatim");
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Nominatim reverse geocode failed: {}", ex.getMessage());
            throw new ServiceUnavailableException("Unable to look up your address. Please enter it manually.");
        }
    }

    private ReverseGeocodeDTO reverseViaGoogle(double lat, double lon) {
        String url = String.format(Locale.US,
                "https://maps.googleapis.com/maps/api/geocode/json?latlng=%.7f,%.7f&key=%s",
                lat, lon, googleApiKey.trim());
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ServiceUnavailableException("Unable to detect address from coordinates right now.");
            }
            JsonNode root = objectMapper.readTree(response.body());
            JsonNode results = root.path("results");
            if (!results.isArray() || results.isEmpty()) {
                throw new ServiceUnavailableException("No readable address found at this location.");
            }
            JsonNode first = results.get(0);
            String city = "", state = "", area = "", street = "", pincode = "";
            for (JsonNode comp : first.path("address_components")) {
                String longName = comp.path("long_name").asText("");
                for (JsonNode typeNode : comp.path("types")) {
                    String t = typeNode.asText("");
                    if ("locality".equals(t) && city.isBlank()) city = longName;
                    else if ("administrative_area_level_1".equals(t) && state.isBlank()) state = longName;
                    else if (("sublocality_level_1".equals(t) || "sublocality".equals(t)) && area.isBlank()) area = longName;
                    else if ("route".equals(t) && street.isBlank()) street = longName;
                    else if ("postal_code".equals(t) && pincode.isBlank()) {
                        String digits = longName.replaceAll("[^0-9]", "");
                        if (digits.length() >= 6) pincode = digits.substring(0, 6);
                    }
                }
            }
            String formatted = first.path("formatted_address").asText("");
            return new ReverseGeocodeDTO(city, state, area, street.isBlank() ? area : street, pincode, formatted, lat, lon, "google");
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Google reverse geocode failed: {}", ex.getMessage());
            throw new ServiceUnavailableException("Unable to look up your address. Please enter it manually.");
        }
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return "";
    }
}

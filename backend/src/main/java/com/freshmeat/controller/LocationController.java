package com.freshmeat.controller;

import com.freshmeat.dto.ReverseGeocodeDTO;
import com.freshmeat.exception.ApiResponse;
import com.freshmeat.service.GeocodingService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/location")
public class LocationController {

    @Autowired
    private GeocodingService geocodingService;

    @GetMapping("/reverse-geocode")
    public ResponseEntity<ApiResponse<ReverseGeocodeDTO>> reverseGeocode(
            @RequestParam("lat") double lat,
            @RequestParam("lon") double lon) {
        return ResponseEntity.ok(ApiResponse.ok(geocodingService.reverseGeocode(lat, lon)));
    }
}

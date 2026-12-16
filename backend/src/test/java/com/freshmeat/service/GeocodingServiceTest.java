package com.freshmeat.service;

import com.freshmeat.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertThrows;

class GeocodingServiceTest {

    @Test
    void rejectsOutOfRangeCoordinates() {
        GeocodingService service = new GeocodingService();
        assertThrows(BadRequestException.class, () -> service.reverseGeocode(95.0, 80.0));
        assertThrows(BadRequestException.class, () -> service.reverseGeocode(13.0, 190.0));
    }
}

package com.freshmeat.util;

import com.freshmeat.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class MobileNumberUtilTest {

    @Test
    void normalizesValidIndianMobileFormats() {
        assertEquals("9876543210", MobileNumberUtil.normalizeIndianMobile("9876543210"));
        assertEquals("9876543210", MobileNumberUtil.normalizeIndianMobile("+91 98765-43210"));
        assertEquals("9876543210", MobileNumberUtil.normalizeIndianMobile("919876543210"));
        assertEquals("9876543210", MobileNumberUtil.normalizeIndianMobile("09876543210"));
        assertEquals("6000000001", MobileNumberUtil.normalizeIndianMobile("6000000001"));
    }

    @Test
    void rejectsInvalidMobileNumbers() {
        assertThrows(BadRequestException.class, () -> MobileNumberUtil.normalizeIndianMobile(""));
        assertThrows(BadRequestException.class, () -> MobileNumberUtil.normalizeIndianMobile("1234567890"));
        assertThrows(BadRequestException.class, () -> MobileNumberUtil.normalizeIndianMobile("5987654321"));
        assertThrows(BadRequestException.class, () -> MobileNumberUtil.normalizeIndianMobile("98765"));
        assertThrows(BadRequestException.class, () -> MobileNumberUtil.normalizeIndianMobile("abcdefghij"));
    }
}

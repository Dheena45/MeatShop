package com.freshmeat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ReverseGeocodeDTO {
    private String city;
    private String state;
    private String area;
    private String street;
    private String pincode;
    private String formattedAddress;
    private Double latitude;
    private Double longitude;
    private String provider;
}

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiCall } from '../lib/api';
import { useAuth } from './AuthContext';

const LocationContext = createContext(null);

const LOC_KEY = 'fm_delivery_location';
const GEO_KEY = 'fm_detected_geo';

function readStoredLabel() {
  try {
    return localStorage.getItem(LOC_KEY) || 'Select Location';
  } catch {
    return 'Select Location';
  }
}

function readStoredGeo() {
  try {
    const raw = sessionStorage.getItem(GEO_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function LocationProvider({ children }) {
  const { isLoggedIn, role } = useAuth();
  const [locationLabel, setLocationLabel] = useState(readStoredLabel);
  const [detectedGeo, setDetectedGeo] = useState(readStoredGeo);

  const setConfirmedLocation = useCallback((label, geo = null) => {
    const cleaned = (label || '').trim() || 'Select Location';
    setLocationLabel(cleaned);
    try {
      localStorage.setItem(LOC_KEY, cleaned);
      if (geo) {
        setDetectedGeo(geo);
        sessionStorage.setItem(GEO_KEY, JSON.stringify(geo));
      }
    } catch { /* ignore */ }
  }, []);

  // Load default saved address for authenticated customer if no custom location set yet
  useEffect(() => {
    if (!isLoggedIn || role !== 'customer') return;
    apiCall('/api/addresses')
      .then(res => {
        const list = res.data || [];
        const def = list.find(a => a.isDefault) || list[0];
        if (def) {
          const label = [def.area, def.city, def.pincode].filter(Boolean).join(', ');
          if (label) {
            setLocationLabel(label);
            try { localStorage.setItem(LOC_KEY, label); } catch { /* ignore */ }
          }
        }
      })
      .catch(() => {});
  }, [isLoggedIn, role]);

  const detectCurrentLocation = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        reject({ code: 'UNSUPPORTED', message: 'Geolocation is not supported by your browser.' });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        async pos => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          try {
            const res = await apiCall(
              `/api/location/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
            );
            const geo = res.data || {};
            resolve({ ...geo, latitude: lat, longitude: lon });
          } catch (err) {
            reject({
              code: 'GEOCODE_FAILED',
              message: (err && err.message) || 'Could not resolve your address. Please enter it manually.',
              latitude: lat,
              longitude: lon
            });
          }
        },
        err => {
          if (err && err.code === 1) {
            reject({
              code: 'PERMISSION_DENIED',
              message: 'Location permission was denied. Enable location access in your browser site settings or enter your address manually.'
            });
          } else if (err && err.code === 3) {
            reject({
              code: 'TIMEOUT',
              message: 'Location detection timed out. Please try again or enter your address manually.'
            });
          } else {
            reject({
              code: 'POSITION_UNAVAILABLE',
              message: 'Your current location is unavailable right now. Please enter your address manually.'
            });
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }, []);

  return (
    <LocationContext.Provider
      value={{
        locationLabel,
        detectedGeo,
        setConfirmedLocation,
        detectCurrentLocation
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useDeliveryLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useDeliveryLocation must be used within LocationProvider');
  return ctx;
}

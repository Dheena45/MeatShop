import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { showToast } from '../lib/toast';
import { useAuth } from '../context/AuthContext';
import { useDeliveryLocation } from '../context/LocationContext';

const ADDRESS_TYPES = [
  { key: 'Home', icon: 'fa-house' },
  { key: 'Work', icon: 'fa-briefcase' },
  { key: 'Hotel', icon: 'fa-hotel' },
  { key: 'Other', icon: 'fa-location-dot' }
];

const INDIAN_MOBILE_RE = /^[6-9][0-9]{9}$/;

export default function AddAddress() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { setConfirmedLocation, detectCurrentLocation } = useDeliveryLocation();

  const editingAddr = (location.state && location.state.address) || null;
  const redirectTarget = searchParams.get('redirect') || '/cart';
  const shouldAutoDetect = !editingAddr && (searchParams.get('autodetect') === '1' || true);

  const [city, setCity] = useState((editingAddr && editingAddr.city) || '');
  const [stateName, setStateName] = useState((editingAddr && editingAddr.state) || '');
  const [area, setArea] = useState((editingAddr && editingAddr.area) || '');
  const [street, setStreet] = useState((editingAddr && editingAddr.street) || '');
  const [pincode, setPincode] = useState((editingAddr && editingAddr.pincode) || '');
  const [doorNumber, setDoorNumber] = useState((editingAddr && editingAddr.doorNumber) || '');
  const [towerFloor, setTowerFloor] = useState((editingAddr && editingAddr.towerFloor) || '');
  const [landmark, setLandmark] = useState((editingAddr && editingAddr.landmark) || '');

  const [editingCity, setEditingCity] = useState(!editingAddr || !editingAddr.city);
  const [editingAreaStreet, setEditingAreaStreet] = useState(!editingAddr || !editingAddr.area || !editingAddr.street);

  const [contactType, setContactType] = useState(
    (editingAddr && editingAddr.contactType) || 'MYSELF'
  );
  const [receiverName, setReceiverName] = useState(
    (editingAddr && editingAddr.receiverName) || (user && user.name) || ''
  );
  const [receiverPhone, setReceiverPhone] = useState(
    (editingAddr && editingAddr.receiverPhone) || (user && user.phone) || ''
  );

  const [addressType, setAddressType] = useState(
    (editingAddr && (editingAddr.addressType || editingAddr.label)) || 'Home'
  );

  const [coords, setCoords] = useState({
    latitude: (editingAddr && editingAddr.latitude) || null,
    longitude: (editingAddr && editingAddr.longitude) || null
  });

  const [detecting, setDetecting] = useState(false);
  const [detectedSuccess, setDetectedSuccess] = useState(false);
  const [geoError, setGeoError] = useState(null); // { code, message }
  const [busy, setBusy] = useState(false);
  const autoTriedRef = useRef(false);

  const runLocationDetection = useCallback(async () => {
    setDetecting(true);
    setGeoError(null);
    setDetectedSuccess(false);
    try {
      const geo = await detectCurrentLocation();
      if (geo.city) {
        setCity(geo.city);
        setEditingCity(false);
      }
      if (geo.state) setStateName(geo.state);
      if (geo.area) setArea(geo.area);
      if (geo.street) setStreet(geo.street);
      if (geo.area && geo.street) setEditingAreaStreet(false);
      if (geo.pincode) setPincode(geo.pincode);
      setCoords({ latitude: geo.latitude || null, longitude: geo.longitude || null });
      setDetectedSuccess(true);
      showToast('Current location detected');
    } catch (err) {
      setGeoError({
        code: (err && err.code) || 'ERROR',
        message: (err && err.message) || 'Could not detect location. Please enter your address manually.'
      });
      if (err && err.latitude && err.longitude) {
        setCoords({ latitude: err.latitude, longitude: err.longitude });
      }
    } finally {
      setDetecting(false);
    }
  }, [detectCurrentLocation]);

  // Automatically request/detect location once on new address entry (never overwrite existing saved address)
  useEffect(() => {
    if (autoTriedRef.current || !shouldAutoDetect) return;
    autoTriedRef.current = true;
    runLocationDetection();
  }, [shouldAutoDetect, runLocationDetection]);

  useEffect(() => {
    if (contactType === 'MYSELF') {
      if (user && user.phone) setReceiverPhone(user.phone);
      if (user && user.name && !receiverName) setReceiverName(user.name);
    }
  }, [contactType, user]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleContactTypeChange(nextType) {
    setContactType(nextType);
    if (nextType === 'MYSELF') {
      setReceiverName((user && user.name) || '');
      setReceiverPhone((user && user.phone) || '');
    } else {
      setReceiverName('');
      setReceiverPhone('');
    }
  }

  const completeLocation = [doorNumber, towerFloor, street, area, city, stateName, pincode]
    .filter(v => v && String(v).trim() !== '')
    .join(', ');

  async function handleNext(e) {
    e.preventDefault();
    if (busy) return;

    if (!city.trim()) { showToast('Please enter your city', 'warning'); setEditingCity(true); return; }
    if (!area.trim() || !street.trim()) { showToast('Please enter your area and street', 'warning'); setEditingAreaStreet(true); return; }
    if (!/^\d{6}$/.test(pincode.trim())) { showToast('Please enter a valid 6-digit PIN code', 'warning'); return; }
    if (!doorNumber.trim()) { showToast('Please enter House No. / Flat No.', 'warning'); return; }
    if (!receiverName.trim() || receiverName.trim().length < 2) { showToast("Please enter receiver's name", 'warning'); return; }
    if (!INDIAN_MOBILE_RE.test(receiverPhone.trim())) { showToast('Please enter a valid 10-digit Indian mobile number', 'warning'); return; }

    setBusy(true);
    const payload = {
      label: addressType,
      addressType,
      doorNumber: doorNumber.trim(),
      towerFloor: towerFloor.trim() || null,
      street: street.trim(),
      area: area.trim(),
      landmark: landmark.trim() || null,
      city: city.trim(),
      state: stateName.trim() || city.trim(),
      pincode: pincode.trim(),
      receiverName: receiverName.trim(),
      receiverPhone: receiverPhone.trim(),
      contactType,
      latitude: coords.latitude,
      longitude: coords.longitude,
      isDefault: true
    };

    try {
      const res = editingAddr && editingAddr.id
        ? await apiCall('/api/addresses/' + editingAddr.id, { method: 'PUT', body: payload })
        : await apiCall('/api/addresses', { method: 'POST', body: payload });

      const saved = res.data;
      const locSummary = [payload.area, payload.city, payload.pincode].filter(Boolean).join(', ');
      setConfirmedLocation(locSummary, coords);
      try {
        if (saved && saved.id) sessionStorage.setItem('fm_selected_address_id', String(saved.id));
      } catch { /* ignore */ }

      showToast('Delivery address saved');
      navigate(redirectTarget, { state: { selectedAddressId: saved && saved.id }, replace: true });
    } catch (err) {
      showToast((err && err.message) || 'Could not save address', 'error');
      setBusy(false);
    }
  }

  return (
    <div className="fm-addr-page-root">
      {/* HEADER */}
      <header className="fm-checkout-header">
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={() => navigate(redirectTarget)}
          aria-label="Back"
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <h1 className="fm-checkout-title">Add address details</h1>
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={runLocationDetection}
          disabled={detecting}
          title="Use current GPS location"
          aria-label="Use current GPS location"
        >
          <i className={'fa-solid ' + (detecting ? 'fa-spinner fa-spin' : 'fa-location-crosshairs')}></i>
        </button>
      </header>

      <form className="fm-addr-form-container" onSubmit={handleNext} noValidate>
        {/* GPS STATUS BANNER */}
        {detecting ? (
          <div className="fm-geo-status detecting" role="status">
            <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
            <span>Detecting your current location...</span>
          </div>
        ) : null}

        {detectedSuccess ? (
          <div className="fm-geo-status success" role="status">
            <i className="fa-solid fa-circle-check me-2"></i>
            <span>Current location detected</span>
          </div>
        ) : null}

        {geoError ? (
          <div className="fm-geo-status error" role="alert">
            <div className="flex-grow-1">
              <div className="fw-semibold small">{geoError.message}</div>
              {geoError.code === 'PERMISSION_DENIED' ? (
                <div className="small text-muted mt-1">
                  Open your browser&apos;s site settings (lock icon in the address bar), set Location to Allow, then tap Use Current Location — or enter your address manually below.
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-fm-outline flex-shrink-0"
              onClick={runLocationDetection}
              disabled={detecting}
            >
              Use Current Location
            </button>
          </div>
        ) : null}

        {/* ADDRESS DETAILS */}
        <div className="fm-cart-card">
          <div className="fm-addr-loc-row">
            <div>
              <div className="fm-addr-loc-label">City</div>
              <div className="fm-addr-loc-val">{city || 'Not selected'}</div>
            </div>
            <button
              type="button"
              className="fm-addr-change-btn"
              onClick={() => setEditingCity(e => !e)}
            >
              {editingCity ? 'Done' : 'Change'}
            </button>
          </div>
          {editingCity ? (
            <div className="row g-2 mb-3">
              <div className="col-6">
                <input
                  type="text"
                  className="form-control form-control-fm"
                  placeholder="Enter City*"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                />
              </div>
              <div className="col-6">
                <input
                  type="text"
                  className="form-control form-control-fm"
                  placeholder="State"
                  value={stateName}
                  onChange={e => setStateName(e.target.value)}
                />
              </div>
            </div>
          ) : null}

          <div className="fm-addr-loc-row">
            <div>
              <div className="fm-addr-loc-label">Area &amp; Street</div>
              <div className="fm-addr-loc-val">
                {[area, street].filter(Boolean).join(', ') || 'Not selected'}
              </div>
            </div>
            <button
              type="button"
              className="fm-addr-change-btn"
              onClick={() => setEditingAreaStreet(e => !e)}
            >
              {editingAreaStreet ? 'Done' : 'Change'}
            </button>
          </div>
          {editingAreaStreet ? (
            <div className="row g-2 mb-3">
              <div className="col-12 col-sm-6">
                <input
                  type="text"
                  className="form-control form-control-fm"
                  placeholder="Area / Locality*"
                  value={area}
                  onChange={e => setArea(e.target.value)}
                />
              </div>
              <div className="col-12 col-sm-6">
                <input
                  type="text"
                  className="form-control form-control-fm"
                  placeholder="Street / Road Name*"
                  value={street}
                  onChange={e => setStreet(e.target.value)}
                />
              </div>
            </div>
          ) : null}

          {completeLocation ? (
            <div className="fm-complete-loc-box mb-3">
              <i className="fa-solid fa-location-dot me-2"></i>
              <span>{completeLocation}</span>
            </div>
          ) : null}

          <div className="row g-2">
            <div className="col-12 col-sm-6">
              <label className="form-label small fw-semibold">PIN code *</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={6}
                className="form-control form-control-fm"
                placeholder="6-digit PIN code"
                value={pincode}
                onChange={e => setPincode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
              />
            </div>
            <div className="col-12 col-sm-6">
              <label className="form-label small fw-semibold">House No. / Flat No. *</label>
              <input
                type="text"
                className="form-control form-control-fm"
                placeholder="e.g. 12-A"
                value={doorNumber}
                onChange={e => setDoorNumber(e.target.value)}
              />
            </div>
            <div className="col-12 col-sm-6">
              <label className="form-label small fw-semibold">Tower No. / Floor (Optional)</label>
              <input
                type="text"
                className="form-control form-control-fm"
                placeholder="e.g. Tower B, 3rd Floor"
                value={towerFloor}
                onChange={e => setTowerFloor(e.target.value)}
              />
            </div>
            <div className="col-12 col-sm-6">
              <label className="form-label small fw-semibold">Nearby Landmark (Optional)</label>
              <input
                type="text"
                className="form-control form-control-fm"
                placeholder="e.g. Near Metro Station"
                value={landmark}
                onChange={e => setLandmark(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* CONTACT DETAILS */}
        <div className="fm-cart-card">
          <div className="fm-cart-sec-head">
            <h2>Contact details</h2>
          </div>

          <div className="fm-contact-radios mb-3">
            <label className={'fm-radio-pill' + (contactType === 'MYSELF' ? ' active' : '')}>
              <input
                type="radio"
                name="contactType"
                value="MYSELF"
                checked={contactType === 'MYSELF'}
                onChange={() => handleContactTypeChange('MYSELF')}
              />
              <span>Myself</span>
            </label>
            <label className={'fm-radio-pill' + (contactType === 'SOMEONE_ELSE' ? ' active' : '')}>
              <input
                type="radio"
                name="contactType"
                value="SOMEONE_ELSE"
                checked={contactType === 'SOMEONE_ELSE'}
                onChange={() => handleContactTypeChange('SOMEONE_ELSE')}
              />
              <span>Someone else</span>
            </label>
          </div>

          <div className="row g-2">
            <div className="col-12 col-sm-6">
              <label className="form-label small fw-semibold">Receiver&apos;s Name *</label>
              <input
                type="text"
                className="form-control form-control-fm"
                placeholder="Enter full name"
                value={receiverName}
                onChange={e => setReceiverName(e.target.value)}
              />
            </div>
            <div className="col-12 col-sm-6">
              <label className="form-label small fw-semibold">Receiver&apos;s Mobile Number *</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                className="form-control form-control-fm"
                placeholder="10-digit mobile number"
                value={receiverPhone}
                onChange={e => setReceiverPhone(e.target.value.replace(/\D+/g, '').slice(0, 10))}
                readOnly={contactType === 'MYSELF' && Boolean(user && user.phone)}
              />
            </div>
          </div>
        </div>

        {/* SAVE ADDRESS AS */}
        <div className="fm-cart-card">
          <div className="fm-cart-sec-head">
            <h2>Save address as</h2>
          </div>
          <div className="fm-addr-type-grid">
            {ADDRESS_TYPES.map(t => {
              const active = addressType === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  className={'fm-addr-type-btn' + (active ? ' active' : '')}
                  onClick={() => setAddressType(t.key)}
                >
                  <i className={'fa-solid ' + t.icon}></i>
                  <span>{t.key}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* FIXED BOTTOM NEXT BUTTON */}
        <div className="fm-fixed-checkout-bar">
          <div className="fm-fixed-checkout-inner">
            <button type="submit" className="fm-fixed-cta-btn w-100" style={{ maxWidth: 'none' }} disabled={busy}>
              {busy ? (
                <><span className="spinner-border spinner-border-sm me-2"></span>Saving address...</>
              ) : (
                'Next'
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

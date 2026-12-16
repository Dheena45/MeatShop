import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall, resolveImage } from '../lib/api';
import { fmtMoney, fmtDate, initials } from '../lib/format';
import { showToast } from '../lib/toast';
import { customerOrderStatusClass, customerOrderStatusLabel } from '../lib/orderStatus';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';
import OrdersList from '../components/OrdersList';
import { useAuth } from '../context/AuthContext';

export default function Profile() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { save, token, logout } = useAuth();
  const fileInputRef = useRef(null);

  const initialTab = searchParams.get('tab') || 'personal';
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(initialTab);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // OTP-verified mobile number change state
  const [changingMobile, setChangingMobile] = useState(false);
  const [newMobile, setNewMobile] = useState('');
  const [mobileOtpSent, setMobileOtpSent] = useState(false);
  const [mobileOtp, setMobileOtp] = useState('');
  const [mobileBusy, setMobileBusy] = useState(false);

  const [addresses, setAddresses] = useState([]);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [addrForm, setAddrForm] = useState({
    label: '',
    doorNumber: '',
    street: '',
    area: '',
    city: '',
    state: '',
    pincode: '',
    isDefault: false
  });
  const [savingAddr, setSavingAddr] = useState(false);

  const [recentOrders, setRecentOrders] = useState(null);

  const loadProfile = useCallback(async () => {
    try {
      const res = await apiCall('/api/profile');
      const u = res.data;
      setProfile(u);
      setName(u.name || '');
      setPhone(u.phone || '');
      setEmail(u.email || '');
      save(token, {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        profileImage: u.profileImage,
        role: u.role,
        mobileVerified: u.mobileVerified
      });
    } catch (e) {
      setError(e.message);
    }
  }, [save, token]);

  const loadAddresses = useCallback(async () => {
    try {
      const res = await apiCall('/api/addresses');
      setAddresses(res.data || []);
    } catch (e) {
      showToast(e.message, 'error');
    }
  }, []);

  const loadRecentOrders = useCallback(async () => {
    setRecentOrders(null);
    try {
      const res = await apiCall('/api/orders/my-orders');
      setRecentOrders(res.data || []);
    } catch (e) {
      setRecentOrders([]);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    if (initialTab === 'addresses') loadAddresses();
    if (initialTab === 'orders') loadRecentOrders();
  }, [loadProfile, loadAddresses, loadRecentOrders, initialTab]);

  function openTab(key) {
    setTab(key);
    if (key === 'addresses') loadAddresses();
    if (key === 'orders') loadRecentOrders();
  }

  async function saveProfile() {
    if (savingProfile) return;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName && trimmedName.length < 2) {
      showToast('Full name must be at least 2 characters', 'warning');
      return;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showToast('Please enter a valid email address', 'warning');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiCall('/api/profile', {
        method: 'PUT',
        body: {
          name: trimmedName,
          email: trimmedEmail
        }
      });
      const u = res.data || {};
      setProfile(u);
      setName(u.name || '');
      setEmail(u.email || '');
      save(token, {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        profileImage: u.profileImage,
        role: u.role,
        mobileVerified: u.mobileVerified
      });
      showToast('Profile updated!');
    } catch (e) {
      showToast(e.message || 'Could not update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSendMobileOtp() {
    if (mobileBusy) return;
    if (!/^[6-9][0-9]{9}$/.test(newMobile)) {
      showToast('Enter a valid 10-digit Indian mobile number', 'warning');
      return;
    }
    setMobileBusy(true);
    try {
      await apiCall('/api/profile/mobile/send-otp', {
        method: 'POST',
        body: { mobileNumber: newMobile }
      });
      setMobileOtpSent(true);
      setMobileOtp('');
      showToast(`OTP sent to +91 ${newMobile}`, 'info');
    } catch (e) {
      showToast(e.message || 'Could not send OTP', 'error');
    } finally {
      setMobileBusy(false);
    }
  }

  async function handleVerifyMobileOtp() {
    if (mobileBusy) return;
    if (!/^[0-9]{4}$/.test(mobileOtp)) {
      showToast('Enter the 4-digit OTP', 'warning');
      return;
    }
    setMobileBusy(true);
    try {
      const res = await apiCall('/api/profile/mobile/verify-otp', {
        method: 'POST',
        body: { mobileNumber: newMobile, otp: mobileOtp }
      });
      const u = res.data || {};
      setProfile(u);
      setPhone(u.phone || newMobile);
      save(token, {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        profileImage: u.profileImage,
        role: u.role,
        mobileVerified: u.mobileVerified
      });
      setChangingMobile(false);
      setNewMobile('');
      setMobileOtp('');
      setMobileOtpSent(false);
      showToast('Mobile number verified and updated!');
    } catch (e) {
      showToast(e.message || 'OTP verification failed', 'error');
    } finally {
      setMobileBusy(false);
    }
  }

  async function handlePhotoChange(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiCall('/api/profile/photo', { method: 'POST', formData });
      const u = res.data || {};
      setProfile(u);
      save(token, {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        profileImage: u.profileImage,
        role: u.role,
        mobileVerified: u.mobileVerified
      });
      showToast('Profile photo updated!');
    } catch (err) {
      showToast(err.message || 'Could not upload photo', 'error');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function startEditAddress(a) {
    setEditingAddressId(a.id);
    setAddrForm({
      label: a.label || 'Home',
      doorNumber: a.doorNumber || '',
      street: a.street || '',
      area: a.area || '',
      city: a.city || '',
      state: a.state || '',
      pincode: a.pincode || '',
      isDefault: Boolean(a.isDefault)
    });
  }

  function resetAddressForm() {
    setEditingAddressId(null);
    setAddrForm({ label: '', doorNumber: '', street: '', area: '', city: '', state: '', pincode: '', isDefault: false });
  }

  async function saveAddress() {
    if (savingAddr) return;
    const payload = {
      label: addrForm.label.trim() || 'Home',
      doorNumber: addrForm.doorNumber.trim(),
      street: addrForm.street.trim(),
      area: addrForm.area.trim(),
      city: addrForm.city.trim(),
      state: addrForm.state.trim(),
      pincode: addrForm.pincode.trim(),
      isDefault: Boolean(addrForm.isDefault)
    };
    if (!payload.doorNumber || !payload.street || !payload.area || !payload.city || !payload.state || !payload.pincode) {
      showToast('Please fill all address fields', 'warning');
      return;
    }
    if (!/^\d{6}$/.test(payload.pincode)) {
      showToast('Pincode must be 6 digits', 'warning');
      return;
    }
    setSavingAddr(true);
    try {
      if (editingAddressId != null) {
        await apiCall('/api/addresses/' + editingAddressId, { method: 'PUT', body: payload });
        showToast('Address updated!');
      } else {
        await apiCall('/api/addresses', { method: 'POST', body: payload });
        showToast('Address saved!');
      }
      resetAddressForm();
      loadAddresses();
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setSavingAddr(false);
    }
  }

  function deleteAddress(id) {
    if (!window.confirm('Delete this address?')) return;
    apiCall('/api/addresses/' + id, { method: 'DELETE' })
      .then(() => {
        showToast('Address deleted');
        if (editingAddressId === id) resetAddressForm();
        loadAddresses();
      })
      .catch(e => showToast(e.message, 'error'));
  }

  function onLogout(e) {
    e.preventDefault();
    logout();
    navigate('/', { replace: true });
  }

  if (error) {
    return (
      <section className="section-pad pt-4">
        <div className="container"><EmptyState icon="fa-triangle-exclamation" title={error} /></div>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="section-pad pt-4">
        <div className="container"><Spinner /></div>
      </section>
    );
  }

  const menuItems = [
    { key: 'personal', icon: 'fa-user', label: 'Personal Info' },
    { key: 'addresses', icon: 'fa-location-dot', label: 'Saved Addresses' },
    { key: 'orders', icon: 'fa-box', label: 'Order History' },
    { key: 'myorders', icon: 'fa-truck', label: 'My Orders' }
  ];

  return (
    <section className="section-pad pt-4">
      <div className="container">
        <div className="row g-4">
          <div className="col-lg-3">
            <div className="profile-sidebar">
              <div className="text-center mb-3">
                <div className="profile-avatar">
                  {profile.profileImage ? (
                    <img src={resolveImage(profile.profileImage)} alt="Profile" />
                  ) : (
                    initials(profile.name || 'FM')
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="d-none"
                  onChange={handlePhotoChange}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-fm-outline mb-2"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                >
                  {uploadingPhoto ? 'Uploading...' : <><i className="fa-solid fa-camera me-1"></i>Change Photo</>}
                </button>
                <h6 className="fw-bold mb-0">{profile.name || 'FreshMeat Customer'}</h6>
                <small className="text-muted d-block">+91 {profile.phone}</small>
                {profile.email ? <small className="text-muted d-block">{profile.email}</small> : null}
              </div>
              <div className="profile-menu">
                {menuItems.map(m => (
                  <a key={m.key} className={'nav-link' + (tab === m.key ? ' active' : '')} href="#"
                    onClick={e => { e.preventDefault(); openTab(m.key); }}>
                    <i className={'fa-solid ' + m.icon + ' me-2'}></i>{m.label}
                  </a>
                ))}
                <hr />
                <Link className="nav-link" to="/account">
                  <i className="fa-solid fa-grid-2 me-2"></i>Your Account
                </Link>
                <a className="nav-link text-danger" href="#" onClick={onLogout}>
                  <i className="fa-solid fa-right-from-bracket me-2"></i>Logout
                </a>
              </div>
            </div>
          </div>

          <div className="col-lg-9">
            {tab === 'personal' ? (
              <div className="card card-fm p-4">
                <h5 style={{ fontFamily: 'var(--font-body)', fontWeight: 600 }}>Personal Information</h5>
                <div className="row g-3 mt-2">
                  <div className="col-md-6">
                    <label className="form-label">Full Name (Optional)</label>
                    <input
                      type="text"
                      className="form-control form-control-fm"
                      placeholder="Enter your full name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                    />
                  </div>
                  <div className="col-md-6">
                    <div className="d-flex justify-content-between align-items-center">
                      <label className="form-label mb-1">
                        Registered Mobile Number{' '}
                        {profile.mobileVerified ? (
                          <span className="badge text-bg-success ms-1">Verified</span>
                        ) : null}
                      </label>
                      {!changingMobile ? (
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-decoration-none"
                          onClick={() => { setChangingMobile(true); setMobileOtpSent(false); setNewMobile(''); }}
                        >
                          Change via OTP
                        </button>
                      ) : null}
                    </div>
                    <input
                      type="tel"
                      className="form-control form-control-fm"
                      value={phone ? `+91 ${phone}` : ''}
                      disabled
                    />
                  </div>

                  {changingMobile ? (
                    <div className="col-12">
                      <div className="p-3 rounded-3 border bg-light">
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <strong className="small">Verify New Mobile Number</strong>
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-muted"
                            onClick={() => { setChangingMobile(false); setMobileOtpSent(false); }}
                          >
                            Cancel
                          </button>
                        </div>
                        <div className="row g-2 align-items-center">
                          <div className="col-md-5">
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={10}
                              className="form-control form-control-fm"
                              placeholder="New 10-digit mobile"
                              value={newMobile}
                              onChange={e => setNewMobile(e.target.value.replace(/\D+/g, '').slice(0, 10))}
                              disabled={mobileBusy || mobileOtpSent}
                            />
                          </div>
                          {!mobileOtpSent ? (
                            <div className="col-md-4">
                              <button type="button" className="btn btn-fm btn-sm" onClick={handleSendMobileOtp} disabled={mobileBusy}>
                                {mobileBusy ? 'Sending...' : 'Send 4-Digit OTP'}
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="col-md-3">
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={4}
                                  className="form-control form-control-fm"
                                  placeholder="4-digit OTP"
                                  value={mobileOtp}
                                  onChange={e => setMobileOtp(e.target.value.replace(/\D+/g, '').slice(0, 4))}
                                  disabled={mobileBusy}
                                />
                              </div>
                              <div className="col-md-4">
                                <button type="button" className="btn btn-fm btn-sm" onClick={handleVerifyMobileOtp} disabled={mobileBusy}>
                                  {mobileBusy ? 'Verifying...' : 'Verify & Update'}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="col-12">
                    <label className="form-label">Email Address (Optional)</label>
                    <input
                      type="email"
                      className="form-control form-control-fm"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                    />
                  </div>
                </div>
                <button className="btn btn-fm mt-4" onClick={saveProfile} disabled={savingProfile}>
                  {savingProfile ? 'Saving...' : <><i className="fa-solid fa-floppy-disk me-1"></i>Save Changes</>}
                </button>
              </div>
            ) : null}

            {tab === 'addresses' ? (
              <div className="card card-fm p-4">
                <h5 style={{ fontFamily: 'var(--font-body)', fontWeight: 600 }}>Saved Addresses</h5>
                <div className="mt-3">
                  {addresses.length === 0 ? (
                    <p className="text-muted small">No saved addresses yet.</p>
                  ) : addresses.map(a => (
                    <div className="d-flex justify-content-between align-items-center border-bottom py-2 gap-2" key={a.id}>
                      <div>
                        <strong className="small">{a.label || 'Address'}</strong>{' '}
                        {a.isDefault ? <span className="badge text-bg-primary">Default</span> : null}
                        <div className="text-muted small">
                          {[a.doorNumber, a.street, a.area, a.city, a.state, a.pincode].filter(Boolean).join(', ')}
                        </div>
                      </div>
                      <div className="d-flex gap-2">
                        <button type="button" className="btn btn-sm btn-fm-outline" onClick={() => startEditAddress(a)}>
                          <i className="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" className="btn-icon-xs del" onClick={() => deleteAddress(a.id)}>
                          <i className="fa-solid fa-trash-can"></i>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <hr />
                <h6 className="fw-bold">{editingAddressId != null ? 'Edit Address' : 'Add New Address'}</h6>
                <div className="row g-3 mt-1">
                  <div className="col-md-4"><label className="form-label">Label</label>
                    <input type="text" className="form-control form-control-fm" placeholder="Home / Office" value={addrForm.label} onChange={e => setAddrForm({ ...addrForm, label: e.target.value })} /></div>
                  <div className="col-md-4"><label className="form-label">Door No.</label>
                    <input type="text" className="form-control form-control-fm" value={addrForm.doorNumber} onChange={e => setAddrForm({ ...addrForm, doorNumber: e.target.value })} /></div>
                  <div className="col-md-4"><label className="form-label">Street</label>
                    <input type="text" className="form-control form-control-fm" value={addrForm.street} onChange={e => setAddrForm({ ...addrForm, street: e.target.value })} /></div>
                  <div className="col-md-4"><label className="form-label">Area</label>
                    <input type="text" className="form-control form-control-fm" value={addrForm.area} onChange={e => setAddrForm({ ...addrForm, area: e.target.value })} /></div>
                  <div className="col-md-4"><label className="form-label">City</label>
                    <input type="text" className="form-control form-control-fm" value={addrForm.city} onChange={e => setAddrForm({ ...addrForm, city: e.target.value })} /></div>
                  <div className="col-md-4"><label className="form-label">State</label>
                    <input type="text" className="form-control form-control-fm" value={addrForm.state} onChange={e => setAddrForm({ ...addrForm, state: e.target.value })} /></div>
                  <div className="col-md-6"><label className="form-label">Pincode</label>
                    <input type="text" inputMode="numeric" className="form-control form-control-fm" maxLength={6} value={addrForm.pincode} onChange={e => setAddrForm({ ...addrForm, pincode: e.target.value.replace(/\D+/g, '').slice(0, 6) })} /></div>
                  <div className="col-md-6 d-flex align-items-end">
                    <div className="form-check mb-2">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="addr-default"
                        checked={addrForm.isDefault}
                        onChange={e => setAddrForm({ ...addrForm, isDefault: e.target.checked })}
                      />
                      <label className="form-check-label small" htmlFor="addr-default">Set as default address</label>
                    </div>
                  </div>
                  <div className="col-12 d-flex gap-2">
                    <button className="btn btn-fm" onClick={saveAddress} disabled={savingAddr}>
                      <i className="fa-solid fa-floppy-disk me-1"></i>
                      {editingAddressId != null ? 'Update Address' : 'Add Address'}
                    </button>
                    {editingAddressId != null ? (
                      <button type="button" className="btn btn-fm-outline" onClick={resetAddressForm}>Cancel</button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === 'orders' ? (
              <div className="card card-fm p-4">
                {recentOrders === null ? <Spinner /> : recentOrders.length === 0 ? (
                  <EmptyState icon="fa-box" title="No orders yet" />
                ) : recentOrders.slice(0, 6).map(o => (
                  <div className="d-flex flex-wrap justify-content-between align-items-center border-bottom py-2" key={o.id}>
                    <div>
                      <Link to={'/order-tracking?id=' + o.id} className="fw-bold small">{o.orderNumber}</Link>
                      <div className="text-muted small">{fmtDate(o.createdAt)} &bull; {fmtMoney(o.grandTotal)}</div>
                    </div>
                    <span className={'status-badge status-' + customerOrderStatusClass(o.status)}>{customerOrderStatusLabel(o.status)}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {tab === 'myorders' ? (
              <div className="card card-fm p-4">
                <h5 style={{ fontFamily: 'var(--font-body)', fontWeight: 600 }}>My Orders</h5>
                <div className="mt-3"><OrdersList /></div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

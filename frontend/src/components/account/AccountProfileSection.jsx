import { useRef, useState } from 'react';
import { apiCall, resolveImage } from '../../lib/api';
import { showToast } from '../../lib/toast';
import { useAuth } from '../../context/AuthContext';

export default function AccountProfileSection({ profile, onProfileUpdated }) {
  const { token, save } = useAuth();
  const fileInputRef = useRef(null);

  const [name, setName] = useState((profile && profile.name) || '');
  const [email, setEmail] = useState((profile && profile.email) || '');
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  // OTP-verified mobile number change
  const [changingMobile, setChangingMobile] = useState(false);
  const [newMobile, setNewMobile] = useState('');
  const [mobileOtpSent, setMobileOtpSent] = useState(false);
  const [mobileOtp, setMobileOtp] = useState('');
  const [mobileBusy, setMobileBusy] = useState(false);

  function syncUser(u) {
    save(token, {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      profileImage: u.profileImage,
      role: u.role,
      mobileVerified: u.mobileVerified
    });
    if (onProfileUpdated) onProfileUpdated(u);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (saving) return;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName && trimmedName.length < 2) {
      setBanner({ type: 'warning', text: 'Full name must be at least 2 characters.' });
      return;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setBanner({ type: 'warning', text: 'Please enter a valid email address.' });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/profile', {
        method: 'PUT',
        body: { name: trimmedName, email: trimmedEmail }
      });
      const u = res.data || {};
      setName(u.name || '');
      setEmail(u.email || '');
      syncUser(u);
      setBanner({ type: 'success', text: 'Personal information updated successfully.' });
      showToast('Profile updated');
    } catch (err) {
      setBanner({ type: 'danger', text: err.message || 'Could not update profile.' });
      showToast(err.message || 'Could not update profile', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handlePhotoUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setPhotoBusy(true);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiCall('/api/profile/photo', { method: 'POST', formData });
      syncUser(res.data || {});
      setBanner({ type: 'success', text: 'Profile photo updated.' });
      showToast('Profile photo updated');
    } catch (err) {
      setBanner({ type: 'danger', text: err.message || 'Could not upload photo.' });
      showToast(err.message || 'Could not upload photo', 'error');
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handlePhotoRemove() {
    if (photoBusy || !profile?.profileImage) return;
    setPhotoBusy(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/profile/photo', { method: 'DELETE' });
      syncUser(res.data || {});
      setBanner({ type: 'success', text: 'Profile photo removed.' });
      showToast('Profile photo removed', 'info');
    } catch (err) {
      setBanner({ type: 'danger', text: err.message || 'Could not remove photo.' });
      showToast(err.message || 'Could not remove photo', 'error');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleSendMobileOtp() {
    if (mobileBusy) return;
    if (!/^[6-9][0-9]{9}$/.test(newMobile)) {
      setBanner({ type: 'warning', text: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }
    setMobileBusy(true);
    setBanner(null);
    try {
      await apiCall('/api/profile/mobile/send-otp', {
        method: 'POST',
        body: { mobileNumber: newMobile }
      });
      setMobileOtpSent(true);
      setMobileOtp('');
      setBanner({ type: 'success', text: `Verification OTP sent to +91 ${newMobile}.` });
      showToast(`OTP sent to +91 ${newMobile}`, 'info');
    } catch (err) {
      setBanner({ type: 'danger', text: err.message || 'Could not send OTP.' });
      showToast(err.message || 'Could not send OTP', 'error');
    } finally {
      setMobileBusy(false);
    }
  }

  async function handleVerifyMobileOtp() {
    if (mobileBusy) return;
    if (!/^[0-9]{4}$/.test(mobileOtp)) {
      setBanner({ type: 'warning', text: 'Enter the 4-digit OTP.' });
      return;
    }
    setMobileBusy(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/profile/mobile/verify-otp', {
        method: 'POST',
        body: { mobileNumber: newMobile, otp: mobileOtp }
      });
      syncUser(res.data || {});
      setChangingMobile(false);
      setNewMobile('');
      setMobileOtp('');
      setMobileOtpSent(false);
      setBanner({ type: 'success', text: 'Mobile number verified and updated.' });
      showToast('Mobile number updated!');
    } catch (err) {
      setBanner({ type: 'danger', text: err.message || 'OTP verification failed.' });
      showToast(err.message || 'OTP verification failed', 'error');
    } finally {
      setMobileBusy(false);
    }
  }

  return (
    <div className="d-flex flex-column gap-3">
      {banner ? (
        <div className={`alert alert-${banner.type} mb-0 py-2 px-3 small d-flex justify-content-between align-items-center`} role="alert">
          <span>{banner.text}</span>
          <button type="button" className="btn-close btn-sm" onClick={() => setBanner(null)} aria-label="Close"></button>
        </div>
      ) : null}

      {/* Photo Card */}
      <div className="fm-acc-card">
        <div className="d-flex align-items-center gap-3 flex-wrap">
          <div className="fm-account-avatar fm-account-avatar-lg">
            {profile?.profileImage ? (
              <img src={resolveImage(profile.profileImage)} alt="Profile" />
            ) : (
              <i className="fa-solid fa-user"></i>
            )}
          </div>
          <div className="flex-grow-1">
            <h3 className="h6 fw-bold mb-1">Profile Photo</h3>
            <p className="text-muted small mb-2">Upload, change, or remove your profile picture.</p>
            <div className="d-flex gap-2 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="d-none"
                onChange={handlePhotoUpload}
              />
              <button
                type="button"
                className="btn btn-sm btn-fm-outline"
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                disabled={photoBusy}
              >
                <i className="fa-solid fa-camera me-1"></i>
                {photoBusy ? 'Updating...' : (profile?.profileImage ? 'Change Photo' : 'Upload Photo')}
              </button>
              {profile?.profileImage ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger"
                  onClick={handlePhotoRemove}
                  disabled={photoBusy}
                >
                  <i className="fa-solid fa-trash me-1"></i>Remove Photo
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Personal Details Form */}
      <div className="fm-acc-card">
        <h3 className="h6 fw-bold mb-3">Personal Details</h3>
        <form onSubmit={handleSaveProfile} noValidate>
          <div className="mb-3">
            <label className="form-label small fw-semibold">Full Name</label>
            <input
              type="text"
              className="form-control form-control-fm"
              placeholder="Enter your full name"
              maxLength={100}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </div>
          <div className="mb-3">
            <label className="form-label small fw-semibold">Email Address</label>
            <input
              type="email"
              className="form-control form-control-fm"
              placeholder="you@example.com"
              maxLength={150}
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-fm" disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>

      {/* Registered Mobile Number (OTP Verified) */}
      <div className="fm-acc-card">
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            <h3 className="h6 fw-bold mb-1">Registered Mobile Number</h3>
            <div className="small text-muted">
              {profile?.phone ? `+91 ${profile.phone}` : 'Not set'}
              {profile?.mobileVerified ? (
                <span className="badge bg-success-subtle text-success ms-2">Verified</span>
              ) : null}
            </div>
          </div>
          {!changingMobile ? (
            <button
              type="button"
              className="btn btn-sm btn-fm-outline"
              onClick={() => { setChangingMobile(true); setMobileOtpSent(false); setNewMobile(''); setMobileOtp(''); }}
            >
              Change Number
            </button>
          ) : null}
        </div>

        {changingMobile ? (
          <div className="mt-3 pt-3 border-top">
            {!mobileOtpSent ? (
              <div className="row g-2 align-items-end">
                <div className="col-sm-7">
                  <label className="form-label small fw-semibold">New 10-Digit Mobile Number</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    className="form-control form-control-fm"
                    placeholder="9876543210"
                    value={newMobile}
                    onChange={e => setNewMobile(e.target.value.replace(/\D+/g, '').slice(0, 10))}
                  />
                </div>
                <div className="col-sm-5 d-flex gap-2">
                  <button type="button" className="btn btn-fm flex-grow-1" onClick={handleSendMobileOtp} disabled={mobileBusy}>
                    {mobileBusy ? 'Sending...' : 'Send OTP'}
                  </button>
                  <button type="button" className="btn btn-fm-outline" onClick={() => setChangingMobile(false)} disabled={mobileBusy}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="row g-2 align-items-end">
                <div className="col-sm-6">
                  <label className="form-label small fw-semibold">Enter 4-Digit OTP (+91 {newMobile})</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={4}
                    className="form-control form-control-fm"
                    placeholder="4-digit OTP"
                    value={mobileOtp}
                    onChange={e => setMobileOtp(e.target.value.replace(/\D+/g, '').slice(0, 4))}
                  />
                </div>
                <div className="col-sm-6 d-flex gap-2">
                  <button type="button" className="btn btn-fm flex-grow-1" onClick={handleVerifyMobileOtp} disabled={mobileBusy}>
                    {mobileBusy ? 'Verifying...' : 'Verify & Save'}
                  </button>
                  <button type="button" className="btn btn-fm-outline" onClick={() => setMobileOtpSent(false)} disabled={mobileBusy}>
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { showToast } from '../lib/toast';
import { useAuth } from '../context/AuthContext';

function formatIst(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }) + ' IST';
  } catch {
    return iso;
  }
}

function StatusPill({ status, type = 'login' }) {
  const s = String(status || '').toUpperCase();
  let bg = '#eef2ff';
  let color = '#3730a3';
  if (s === 'SUCCESS' || s === 'SENT') {
    bg = '#e7f6ec';
    color = '#047857';
  } else if (s === 'FAILED') {
    bg = '#fee2e2';
    color = '#b91c1c';
  } else if (s === 'PENDING') {
    bg = '#fff4e0';
    color = '#b45309';
  } else if (s === 'SKIPPED') {
    bg = '#f3f4f6';
    color = '#4b5563';
  }
  return (
    <span
      className="badge"
      style={{ background: bg, color, fontSize: '0.72rem', fontWeight: 600 }}
      title={type === 'email' ? 'Email notification status' : 'Login status'}
    >
      {s || 'UNKNOWN'}
    </span>
  );
}

export default function AdminAccountSettings() {
  const { user, save, logout } = useAuth();
  const navigate = useNavigate();

  const [account, setAccount] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null); // { type: 'success' | 'danger' | 'warning', text }

  // Edit Name
  const [adminName, setAdminName] = useState('');
  const [savingName, setSavingName] = useState(false);

  // Change Email
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);

  // Change Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);

  // Logout all
  const [revoking, setRevoking] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, histRes] = await Promise.all([
        apiCall('/api/admin/account'),
        apiCall('/api/admin/account/login-history')
      ]);
      const acc = accRes?.data || null;
      setAccount(acc);
      setAdminName(acc?.name || '');
      setHistory(Array.isArray(histRes?.data) ? histRes.data : []);
    } catch (e) {
      if (e?.status === 401 || e?.status === 403) {
        showToast('Your session has expired. Please login again.', 'error');
        logout();
        navigate('/admin/login');
        return;
      }
      setBanner({ type: 'danger', text: e?.message || 'Failed to load admin account settings.' });
    } finally {
      setLoading(false);
    }
  }, [logout, navigate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function forceRelogin(message) {
    showToast(message, 'success');
    logout();
    setTimeout(() => navigate('/admin/login', { replace: true }), 400);
  }

  async function onSaveName(e) {
    e.preventDefault();
    const trimmed = adminName.trim();
    if (trimmed.length < 2) {
      setBanner({ type: 'warning', text: 'Admin name must be at least 2 characters.' });
      return;
    }
    setSavingName(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/admin/account/name', {
        method: 'PUT',
        body: { name: trimmed }
      });
      const updated = res?.data;
      setAccount(updated);
      if (user) {
        const token = localStorage.getItem('freshmeat_admin_token');
        save(token, { ...user, name: updated?.name || trimmed });
      }
      setBanner({ type: 'success', text: 'Admin name updated successfully.' });
      showToast('Admin name updated successfully.');
    } catch (err) {
      setBanner({ type: 'danger', text: err?.message || 'Could not update admin name.' });
      showToast(err?.message || 'Could not update admin name.', 'error');
    } finally {
      setSavingName(false);
    }
  }

  async function onInitiateEmailChange(e) {
    e.preventDefault();
    if (!emailCurrentPassword || !newEmail.trim()) {
      setBanner({ type: 'warning', text: 'Please enter your current password and new email address.' });
      return;
    }
    setEmailBusy(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/admin/account/email/initiate', {
        method: 'POST',
        body: { currentPassword: emailCurrentPassword, newEmail: newEmail.trim() }
      });
      setOtpSent(true);
      setBanner({ type: 'success', text: res?.message || 'Verification OTP sent to your new email address.' });
      showToast('Verification OTP sent.');
    } catch (err) {
      setBanner({ type: 'danger', text: err?.message || 'Could not initiate email change.' });
      showToast(err?.message || 'Could not initiate email change.', 'error');
    } finally {
      setEmailBusy(false);
    }
  }

  async function onVerifyEmailChange(e) {
    e.preventDefault();
    if (!emailOtp.trim()) {
      setBanner({ type: 'warning', text: 'Please enter the 6-digit verification OTP.' });
      return;
    }
    setEmailBusy(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/admin/account/email/verify', {
        method: 'POST',
        body: { newEmail: newEmail.trim(), otp: emailOtp.trim() }
      });
      forceRelogin(res?.message || 'Email updated successfully. Please sign in again.');
    } catch (err) {
      setBanner({ type: 'danger', text: err?.message || 'Invalid or expired OTP.' });
      showToast(err?.message || 'OTP verification failed.', 'error');
      setEmailBusy(false);
    }
  }

  async function onChangePassword(e) {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      setBanner({ type: 'warning', text: 'Please fill in all password fields.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setBanner({ type: 'danger', text: 'New password and confirm password do not match.' });
      return;
    }
    setPwdBusy(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/admin/account/password', {
        method: 'PUT',
        body: { currentPassword, newPassword, confirmPassword }
      });
      forceRelogin(res?.message || 'Password changed. All sessions revoked. Please sign in again.');
    } catch (err) {
      setBanner({ type: 'danger', text: err?.message || 'Could not change password.' });
      showToast(err?.message || 'Could not change password.', 'error');
      setPwdBusy(false);
    }
  }

  async function onLogoutAllDevices() {
    setRevoking(true);
    setBanner(null);
    try {
      const res = await apiCall('/api/admin/account/logout-all', { method: 'POST' });
      forceRelogin(res?.message || 'All admin sessions revoked. Please sign in again.');
    } catch (err) {
      setBanner({ type: 'danger', text: err?.message || 'Could not revoke sessions.' });
      showToast(err?.message || 'Could not revoke sessions.', 'error');
      setRevoking(false);
    }
  }

  if (loading) {
    return (
      <div className="admin-card p-4 text-center">
        <span className="spinner-border spinner-border-sm me-2"></span>Loading account settings...
      </div>
    );
  }

  return (
    <div className="d-flex flex-column gap-4">
      {banner ? (
        <div className={`alert alert-${banner.type} mb-0 d-flex justify-content-between align-items-center`} role="alert">
          <span>{banner.text}</span>
          <button type="button" className="btn-close" onClick={() => setBanner(null)} aria-label="Close"></button>
        </div>
      ) : null}

      {account && !account.smtpConfigured ? (
        <div className="alert alert-warning mb-0" role="alert">
          <i className="fa-solid fa-triangle-exclamation me-2"></i>
          <strong>SMTP not configured:</strong> Set <code>SPRING_MAIL_USERNAME</code> and <code>SPRING_MAIL_PASSWORD</code> in <code>backend/.env</code> to enable real login alert emails and email-change OTP delivery.
        </div>
      ) : null}

      <div className="row g-4">
        {/* Edit Admin Name */}
        <div className="col-lg-6">
          <div className="admin-card h-100 p-4">
            <h5 className="fw-bold mb-1" style={{ color: '#8B0000' }}>
              <i className="fa-solid fa-user-pen me-2"></i>Edit Admin Name
            </h5>
            <p className="text-muted small mb-3">
              Single Administrator Account &bull; Registered Email: <strong>{account?.email}</strong>
            </p>
            <form onSubmit={onSaveName}>
              <div className="mb-3">
                <label className="form-label fw-semibold small">Full Name</label>
                <input
                  type="text"
                  className="form-control form-control-fm"
                  value={adminName}
                  onChange={e => setAdminName(e.target.value)}
                  maxLength={100}
                  required
                />
              </div>
              <button className="btn-admin" type="submit" disabled={savingName}>
                {savingName ? 'Saving...' : 'Save Name'}
              </button>
            </form>

            <hr className="my-4" />

            <h6 className="fw-bold mb-1" style={{ color: '#8B0000' }}>
              <i className="fa-solid fa-shield-halved me-2"></i>Session Security
            </h6>
            <p className="text-muted small mb-3">
              Revoke all active JWT sessions across every browser and device immediately.
            </p>
            <button
              type="button"
              className="btn-admin-outline"
              onClick={onLogoutAllDevices}
              disabled={revoking}
            >
              <i className="fa-solid fa-right-from-bracket me-2"></i>
              {revoking ? 'Revoking Sessions...' : 'Logout All Devices'}
            </button>
          </div>
        </div>

        {/* Change Admin Email */}
        <div className="col-lg-6">
          <div className="admin-card h-100 p-4">
            <h5 className="fw-bold mb-1" style={{ color: '#8B0000' }}>
              <i className="fa-solid fa-envelope-circle-check me-2"></i>Change Admin Email
            </h5>
            <p className="text-muted small mb-3">
              Requires your current password and OTP verification on the new email. Your old email will be notified.
            </p>
            {!otpSent ? (
              <form onSubmit={onInitiateEmailChange}>
                <div className="mb-3">
                  <label className="form-label fw-semibold small">Current Password</label>
                  <input
                    type="password"
                    className="form-control form-control-fm"
                    value={emailCurrentPassword}
                    onChange={e => setEmailCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-semibold small">New Email Address</label>
                  <input
                    type="email"
                    className="form-control form-control-fm"
                    placeholder="new-admin@example.com"
                    value={newEmail}
                    onChange={e => setNewEmail(e.target.value)}
                    required
                  />
                </div>
                <button className="btn-admin" type="submit" disabled={emailBusy}>
                  {emailBusy ? 'Sending OTP...' : 'Send Verification OTP'}
                </button>
              </form>
            ) : (
              <form onSubmit={onVerifyEmailChange}>
                <div className="mb-3">
                  <label className="form-label fw-semibold small">New Email Address</label>
                  <input type="email" className="form-control form-control-fm" value={newEmail} disabled />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-semibold small">6-Digit Verification OTP</label>
                  <input
                    type="text"
                    className="form-control form-control-fm"
                    placeholder="Enter 6-digit OTP"
                    maxLength={6}
                    value={emailOtp}
                    onChange={e => setEmailOtp(e.target.value)}
                    required
                  />
                </div>
                <div className="d-flex gap-2">
                  <button className="btn-admin" type="submit" disabled={emailBusy}>
                    {emailBusy ? 'Verifying...' : 'Verify & Update Email'}
                  </button>
                  <button
                    type="button"
                    className="btn-admin-outline"
                    onClick={() => { setOtpSent(false); setEmailOtp(''); }}
                    disabled={emailBusy}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Change Admin Password */}
      <div className="admin-card p-4">
        <h5 className="fw-bold mb-1" style={{ color: '#8B0000' }}>
          <i className="fa-solid fa-key me-2"></i>Change Admin Password
        </h5>
        <p className="text-muted small mb-3">
          Must be at least 8 characters with uppercase, lowercase, number, and special character. Changing your password revokes all existing sessions.
        </p>
        <form onSubmit={onChangePassword}>
          <div className="row g-3">
            <div className="col-md-4">
              <label className="form-label fw-semibold small">Current Password</label>
              <input
                type="password"
                className="form-control form-control-fm"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="col-md-4">
              <label className="form-label fw-semibold small">New Password</label>
              <input
                type="password"
                className="form-control form-control-fm"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                required
              />
            </div>
            <div className="col-md-4">
              <label className="form-label fw-semibold small">Confirm New Password</label>
              <input
                type="password"
                className="form-control form-control-fm"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="mt-3">
            <button className="btn-admin" type="submit" disabled={pwdBusy}>
              {pwdBusy ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      {/* Login History */}
      <div className="admin-card p-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div>
            <h5 className="fw-bold mb-1" style={{ color: '#8B0000' }}>
              <i className="fa-solid fa-clock-rotate-left me-2"></i>Admin Login History
            </h5>
            <p className="text-muted small mb-0">Recent login attempts and security email alert delivery status.</p>
          </div>
          <button type="button" className="btn-admin-outline" onClick={loadData}>
            <i className="fa-solid fa-rotate me-1"></i>Refresh
          </button>
        </div>

        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead>
              <tr>
                <th>Timestamp (IST)</th>
                <th>IP Address</th>
                <th>Device</th>
                <th>Browser</th>
                <th>Login Status</th>
                <th>Email Alert</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center text-muted py-4">
                    No login history recorded yet.
                  </td>
                </tr>
              ) : (
                history.map(item => (
                  <tr key={item.id}>
                    <td className="small">{formatIst(item.loginTimestamp)}</td>
                    <td className="small font-monospace">{item.ipAddress || '—'}</td>
                    <td className="small">{item.device || '—'}</td>
                    <td className="small">{item.browser || '—'}</td>
                    <td><StatusPill status={item.loginStatus} type="login" /></td>
                    <td>
                      <StatusPill status={item.emailNotificationStatus} type="email" />
                      {item.emailError ? (
                        <div className="text-danger" style={{ fontSize: '0.72rem' }}>{item.emailError}</div>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { showToast } from '../lib/toast';
import { useAuth } from '../context/AuthContext';

/* Staff login (Admin & Delivery Boy) — kept separate from customer mobile auth. */
export default function StaffLogin({ forcedRole = null }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { save } = useAuth();
  const roleHint = forcedRole || searchParams.get('role') || 'admin';
  const redirect = searchParams.get('redirect');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const subText = roleHint === 'delivery'
    ? 'Delivery partner login. Sign in to view your assigned deliveries.'
    : 'Administrator sign in. Enter your registered admin email and password.';
  const headingAccent = roleHint === 'delivery' ? 'Meat Delivery' : 'Meat Admin';

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');
    if (!email.trim() || !password) {
      const msg = 'Please enter email and password';
      setErrorMsg(msg);
      showToast(msg, 'warning');
      return;
    }
    setBusy(true);
    try {
      const endpoint = roleHint === 'admin' ? '/api/auth/admin/login' : '/api/auth/login';
      const res = await apiCall(endpoint, {
        method: 'POST',
        body: { email: email.trim(), password }
      });
      const { token, id, name, role } = res.data;
      const upperRole = String(role || '').toUpperCase();
      if (roleHint === 'admin' && upperRole !== 'ADMIN' && upperRole !== 'ROLE_ADMIN') {
        throw new Error('Access denied. Administrator account required.');
      }
      save(token, { id, name, email: email.trim(), role });
      showToast('Welcome back, ' + String(name || 'Staff').split(' ')[0] + '!');
      const dest = (upperRole === 'ADMIN' || upperRole === 'ROLE_ADMIN')
        ? (redirect || '/admin/dashboard')
        : (upperRole === 'DELIVERY_BOY' || upperRole === 'ROLE_DELIVERY_BOY')
          ? '/delivery/dashboard'
          : (redirect || '/');
      setTimeout(() => navigate(dest), 150);
    } catch (err) {
      const msg = err.message || 'Login failed';
      setErrorMsg(msg);
      showToast(msg, 'error');
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap px-3">
      <div className="auth-card w-100" style={{ maxWidth: '430px' }}>
        <div className="auth-head">
          <h2 style={{ fontFamily: 'var(--font-head)' }}>
            Fresh<span style={{ color: 'var(--gold-light)' }}>{headingAccent}</span>
          </h2>
          <p>{subText}</p>
        </div>
        <div className="auth-body">
          {errorMsg ? (
            <div className="alert alert-danger py-2 small mb-3" role="alert">
              <i className="fa-solid fa-circle-exclamation me-2"></i>{errorMsg}
            </div>
          ) : null}
          <form onSubmit={onSubmit} noValidate>
            <div className="mb-3">
              <label className="form-label fw-semibold small">Staff Email Address</label>
              <input
                type="email"
                className="form-control form-control-fm"
                placeholder="staff@freshmeat.com"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="mb-3">
              <label className="form-label fw-semibold small">Password</label>
              <div className="fm-password-group">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="fm-eye-btn"
                  onClick={() => setShowPassword(s => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  <i className={'fa-regular ' + (showPassword ? 'fa-eye-slash' : 'fa-eye')}></i>
                </button>
              </div>
            </div>
            <button className="btn btn-fm w-100 btn-fm-lg mt-2" type="submit" disabled={busy}>
              {busy ? (
                <><span className="spinner-border spinner-border-sm me-2"></span>Logging in...</>
              ) : (
                <><i className="fa-solid fa-right-to-bracket me-2"></i>Staff Login</>
              )}
            </button>
          </form>
          <div className="text-center mt-3">
            <Link to="/" className="small text-muted">Back to FreshMeat Store</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

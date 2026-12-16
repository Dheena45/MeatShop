import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { showToast } from '../lib/toast';
import { useAuth } from '../context/AuthContext';

export default function VerifyOtp() {
  const location = useLocation();
  const navigate = useNavigate();
  const { save, isLoggedIn } = useAuth();

  const state = location.state || {};
  const mobileNumber = state.mobileNumber || '';
  const redirect = state.redirect || '/';
  const initialCooldown = typeof state.cooldown === 'number' ? state.cooldown : 30;

  const [digits, setDigits] = useState(['', '', '', '']);
  const [cooldown, setCooldown] = useState(initialCooldown);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const inputRefs = useRef([]);
  const verifyingRef = useRef(false);

  // Already logged in -> never stay on OTP screen
  useEffect(() => {
    if (isLoggedIn) {
      navigate('/', { replace: true });
    }
  }, [isLoggedIn, navigate]);

  // Missing mobile number -> back to login
  useEffect(() => {
    if (!mobileNumber) {
      navigate('/auth', { replace: true });
    }
  }, [mobileNumber, navigate]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const submitOtp = useCallback(async (otpCode) => {
    if (verifyingRef.current || !mobileNumber || otpCode.length !== 4) return;
    verifyingRef.current = true;
    setBusy(true);
    setError('');
    try {
      const res = await apiCall('/api/auth/customer/verify-otp', {
        method: 'POST',
        body: { mobileNumber, otp: otpCode }
      });
      const u = res.data || {};
      save(u.token, {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone || mobileNumber,
        profileImage: u.profileImage,
        role: u.role,
        mobileVerified: u.mobileVerified
      });
      showToast(u.name ? `Welcome back, ${String(u.name).split(' ')[0]}!` : 'Welcome to FreshMeat!');
      navigate(redirect || '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid or expired OTP. Please try again.');
      setDigits(['', '', '', '']);
      verifyingRef.current = false;
      setBusy(false);
      setTimeout(() => {
        if (inputRefs.current[0]) inputRefs.current[0].focus();
      }, 40);
    }
  }, [mobileNumber, navigate, redirect, save]);

  function updateDigits(nextDigits) {
    setDigits(nextDigits);
    const code = nextDigits.join('');
    if (code.length === 4 && /^[0-9]{4}$/.test(code)) {
      submitOtp(code);
    }
  }

  function handleChange(index, rawValue) {
    if (busy) return;
    setError('');
    const cleaned = String(rawValue || '').replace(/\D+/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Support SMS autofill / multi-digit paste inside an input
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 4).split('');
      const next = ['', '', '', ''];
      for (let i = 0; i < chars.length; i++) {
        next[i] = chars[i];
      }
      const focusIdx = Math.min(chars.length, 3);
      if (inputRefs.current[focusIdx]) inputRefs.current[focusIdx].focus();
      updateDigits(next);
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    if (index < 3 && inputRefs.current[index + 1]) {
      inputRefs.current[index + 1].focus();
    }
    updateDigits(next);
  }

  function handleKeyDown(index, e) {
    if (busy) return;
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        setDigits(next);
        if (inputRefs.current[index - 1]) inputRefs.current[index - 1].focus();
      }
    }
  }

  function handlePaste(e) {
    if (busy) return;
    const text = (e.clipboardData || window.clipboardData).getData('text');
    const cleaned = String(text || '').replace(/\D+/g, '').slice(0, 4);
    if (!cleaned) return;
    e.preventDefault();
    const next = ['', '', '', ''];
    for (let i = 0; i < cleaned.length; i++) {
      next[i] = cleaned[i];
    }
    const focusIdx = Math.min(cleaned.length, 3);
    if (inputRefs.current[focusIdx]) inputRefs.current[focusIdx].focus();
    updateDigits(next);
  }

  async function handleResend() {
    if (busy || cooldown > 0) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiCall('/api/auth/customer/resend-otp', {
        method: 'POST',
        body: { mobileNumber, purpose: 'LOGIN' }
      });
      const data = res.data || {};
      setDigits(['', '', '', '']);
      setCooldown(data.resendCooldownSeconds || 30);
      showToast('A new 4-digit OTP has been sent', 'info');
      setTimeout(() => {
        if (inputRefs.current[0]) inputRefs.current[0].focus();
      }, 40);
    } catch (err) {
      setError(err.message || 'Unable to resend OTP.');
    } finally {
      setBusy(false);
    }
  }

  if (!mobileNumber) return null;

  return (
    <div className="fm-blinkit-shell">
      <div className="fm-blinkit-card fm-otp-card">
        <div className="fm-otp-topbar">
          <button
            type="button"
            className="fm-back-arrow"
            aria-label="Change mobile number"
            onClick={() => navigate('/auth', { replace: true })}
            disabled={busy}
          >
            <i className="fa-solid fa-arrow-left"></i>
          </button>
          <span className="fm-otp-topbar-title">OTP Verification</span>
        </div>

        <div className="fm-otp-body">
          <p className="fm-otp-subtitle">
            We&apos;ve sent a verification code to <br />
            <strong>+91 {mobileNumber}</strong>
          </p>

          {error ? (
            <div className="fm-auth-alert" role="alert">
              <i className="fa-solid fa-circle-exclamation me-2"></i>
              <span>{error}</span>
            </div>
          ) : null}

          <div className="fm-otp-boxes" onPaste={handlePaste}>
            {[0, 1, 2, 3].map(idx => (
              <input
                key={idx}
                ref={el => { inputRefs.current[idx] = el; }}
                type="tel"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={idx === 0 ? 4 : 1}
                aria-label={`OTP digit ${idx + 1}`}
                className={'fm-otp-box' + (error ? ' is-invalid' : '') + (digits[idx] ? ' is-filled' : '')}
                value={digits[idx]}
                onChange={e => handleChange(idx, e.target.value)}
                onKeyDown={e => handleKeyDown(idx, e)}
                disabled={busy}
                autoFocus={idx === 0}
              />
            ))}
          </div>

          {busy ? (
            <div className="fm-otp-verifying">
              <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
              Verifying OTP...
            </div>
          ) : null}

          <div className="fm-otp-resend-row">
            {cooldown > 0 ? (
              <span className="fm-resend-wait">Resend OTP in {cooldown}s</span>
            ) : (
              <button
                type="button"
                className="fm-link-btn"
                onClick={handleResend}
                disabled={busy}
              >
                Resend OTP
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

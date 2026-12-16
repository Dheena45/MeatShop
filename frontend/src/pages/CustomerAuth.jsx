import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall, resolveImage } from '../lib/api';
import { showToast } from '../lib/toast';
import { useAuth } from '../context/AuthContext';

const INDIAN_MOBILE_RE = /^[6-9][0-9]{9}$/;

const SHOWCASE_ITEMS = [
  { label: 'Chicken', img: '/images/chicken-curry-cut.jpg', icon: 'fa-drumstick-bite' },
  { label: 'Mutton', img: '/images/Chicken_Curry_Cut.png', icon: 'fa-bone' },
  { label: 'Fish', img: '/images/chicken-boneless-breast.jpg', icon: 'fa-fish' },
  { label: 'Seafood', img: '/images/chicken-wings.jpg', icon: 'fa-shrimp' },
  { label: 'Eggs', img: '/images/chicken-leg-boneless.jpg', icon: 'fa-egg' }
];

export default function CustomerAuth() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isLoggedIn } = useAuth();

  const redirect = searchParams.get('redirect') || '/';
  const [mobileNumber, setMobileNumber] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isLoggedIn) {
      navigate('/', { replace: true });
    }
  }, [isLoggedIn, navigate]);

  const isValidMobile = INDIAN_MOBILE_RE.test(mobileNumber);

  async function handleContinue(e) {
    e.preventDefault();
    if (!isValidMobile || busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiCall('/api/auth/customer/send-otp', {
        method: 'POST',
        body: { mobileNumber }
      });
      const data = res.data || {};
      showToast(`OTP sent to +91 ${mobileNumber}`, 'info');
      navigate('/verify-otp', {
        state: {
          mobileNumber,
          redirect,
          cooldown: data.resendCooldownSeconds || 30
        }
      });
    } catch (err) {
      setError(err.message || 'Unable to send OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fm-blinkit-shell">
      <div className="fm-blinkit-card">
        {/* Top product showcase */}
        <div className="fm-showcase-strip" aria-hidden="true">
          {SHOWCASE_ITEMS.map(item => (
            <div className="fm-showcase-tile" key={item.label}>
              <img
                src={resolveImage(item.img)}
                alt={item.label}
                onError={e => { e.currentTarget.style.display = 'none'; }}
              />
              <span className="fm-showcase-label">
                <i className={'fa-solid ' + item.icon + ' me-1'}></i>
                {item.label}
              </span>
            </div>
          ))}
        </div>

        {/* Brand & Headings */}
        <div className="fm-blinkit-body">
          <div className="fm-blinkit-brand">
            <Link to="/" className="fm-blinkit-logo" aria-label="FreshMeat Home">
              <span className="fm-blinkit-logo-icon">
                <i className="fa-solid fa-drumstick-bite"></i>
              </span>
              <span className="fm-blinkit-logo-text">
                Fresh<span>Meat</span>
              </span>
            </Link>
            <p className="fm-blinkit-tagline">Fresh meat at your doorstep</p>
          </div>

          <h1 className="fm-blinkit-title">Log in or Sign up</h1>

          {error ? (
            <div className="fm-auth-alert" role="alert">
              <i className="fa-solid fa-circle-exclamation me-2"></i>
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleContinue} noValidate>
            <div className="fm-field">
              <label htmlFor="fm-mobile" className="visually-hidden">Mobile Number</label>
              <div className={'fm-phone-group' + (error ? ' is-invalid' : '')}>
                <span className="fm-country-code" aria-hidden="true">
                  <span className="fm-flag">🇮🇳</span> +91
                </span>
                <input
                  id="fm-mobile"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  placeholder="Enter mobile number"
                  value={mobileNumber}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D+/g, '').slice(0, 10);
                    setMobileNumber(digits);
                    if (error) setError('');
                  }}
                  disabled={busy}
                  autoFocus
                />
              </div>
              {mobileNumber.length > 0 && !isValidMobile ? (
                <div className="fm-field-hint">Enter a 10-digit Indian mobile number starting with 6–9</div>
              ) : null}
            </div>

            <button
              type="submit"
              className="fm-continue-btn"
              disabled={!isValidMobile || busy}
            >
              {busy ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                  Sending OTP...
                </>
              ) : (
                'Continue'
              )}
            </button>
          </form>

          <p className="fm-legal-note">
            By continuing, you agree to our{' '}
            <Link to="/terms">Terms &amp; Conditions</Link> and{' '}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}

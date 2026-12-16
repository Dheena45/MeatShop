import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiCall, resolveImage } from '../lib/api';
import { showToast } from '../lib/toast';
import Spinner from '../components/Spinner';
import OrdersList from '../components/OrdersList';
import CustomerBottomNav from '../components/CustomerBottomNav';
import AccountProfileSection from '../components/account/AccountProfileSection';
import AccountAddressesSection from '../components/account/AccountAddressesSection';
import AccountFavouritesSection from '../components/account/AccountFavouritesSection';
import AccountPaymentsSection from '../components/account/AccountPaymentsSection';
import {
  AccountAboutSection,
  AccountCouponsSection,
  AccountFeedbackSection,
  AccountNotificationsSection,
  AccountSupportSection
} from '../components/account/AccountEngagementSections';

const ACCOUNT_OPTIONS = [
  { key: 'personal', icon: 'fa-user-pen', label: 'Personal Information', sub: 'Name, email, photo & mobile OTP' },
  { key: 'orders', icon: 'fa-box-open', label: 'Order History', sub: 'Track, view, invoice & reorder', to: '/orders' },
  { key: 'addresses', icon: 'fa-location-dot', label: 'Saved Addresses', sub: 'Home, Work, Hotel & GPS locations' },
  { key: 'favourites', icon: 'fa-heart', label: 'My Favourites', sub: 'Saved cuts & quick add to cart' },
  { key: 'payments', icon: 'fa-credit-card', label: 'Payment History', sub: 'Transactions & payment status' },
  { key: 'coupons', icon: 'fa-tags', label: 'Coupons & Offers', sub: 'Active discounts & promo codes' },
  { key: 'notifications', icon: 'fa-bell', label: 'Notifications', sub: 'Order updates & offer alerts' },
  { key: 'support', icon: 'fa-headset', label: 'Help & Support', sub: 'Call, WhatsApp & email support' },
  { key: 'feedback', icon: 'fa-comment-dots', label: 'Feedback', sub: 'Share your FreshMeat experience' },
  { key: 'about', icon: 'fa-circle-info', label: 'About FreshMeat', sub: 'Our quality promise & store details' },
  { key: 'terms', icon: 'fa-file-contract', label: 'Terms & Conditions', sub: 'Usage & delivery terms', to: '/terms' },
  { key: 'privacy', icon: 'fa-shield-halved', label: 'Privacy Policy', sub: 'How we protect your data', to: '/privacy' }
];

const SECTION_TITLES = {
  personal: 'Personal Information',
  orders: 'Order History',
  addresses: 'Saved Addresses',
  favourites: 'My Favourites',
  payments: 'Payment History',
  coupons: 'Coupons & Offers',
  notifications: 'Notifications',
  support: 'Help & Support',
  feedback: 'Feedback',
  about: 'About FreshMeat'
};

export default function Account() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, token, save, logout } = useAuth();

  const activeSection = searchParams.get('section') || 'hub';
  const [profile, setProfile] = useState(user || null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const loadProfile = useCallback(async () => {
    setError('');
    try {
      const res = await apiCall('/api/profile');
      const u = res.data;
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
    } catch (e) {
      if (e && e.status === 401) {
        logout();
        navigate('/auth?redirect=%2Faccount', { replace: true });
        return;
      }
      setError(e.message || 'Could not load account details');
    } finally {
      setLoading(false);
    }
  }, [token, save, logout, navigate]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  function openSection(key) {
    if (key === 'hub') {
      setSearchParams({});
    } else {
      setSearchParams({ section: key });
    }
  }

  function confirmLogout() {
    logout();
    try {
      localStorage.removeItem('fm_wishlist_ids');
      sessionStorage.removeItem('fm_selected_address_id');
      sessionStorage.removeItem('fm_detected_geo');
    } catch { /* ignore */ }
    setShowLogoutConfirm(false);
    showToast('Logged out successfully');
    navigate('/auth', { replace: true });
  }

  const hasName = Boolean(profile?.name && profile.name.trim());
  const displayPhone = profile?.phone ? `+91 ${profile.phone}` : (profile?.email || 'Registered Customer');
  const displayName = hasName ? profile.name.trim() : displayPhone;

  function renderSectionBody() {
    switch (activeSection) {
      case 'personal':
        return <AccountProfileSection profile={profile} onProfileUpdated={u => setProfile(u)} />;
      case 'orders':
        return <OrdersList showFilters />;
      case 'addresses':
        return <AccountAddressesSection />;
      case 'favourites':
        return <AccountFavouritesSection />;
      case 'payments':
        return <AccountPaymentsSection />;
      case 'coupons':
        return <AccountCouponsSection />;
      case 'notifications':
        return <AccountNotificationsSection />;
      case 'support':
        return <AccountSupportSection />;
      case 'feedback':
        return <AccountFeedbackSection />;
      case 'about':
        return <AccountAboutSection />;
      default:
        return null;
    }
  }

  return (
    <div className="fm-account-page">
      <div className="fm-account-scroll">
        <div className="container fm-account-container">
          {loading && !profile ? (
            <div className="py-5 text-center"><Spinner /></div>
          ) : null}

          {error && !profile ? (
            <div className="fm-acc-card text-center py-4">
              <p className="text-danger small mb-3">{error}</p>
              <button type="button" className="btn btn-sm btn-fm" onClick={loadProfile}>Retry</button>
            </div>
          ) : null}

          {activeSection === 'hub' && profile ? (
            <>
              {/* Customer Profile Header */}
              <div className="fm-account-header-card">
                <div className="fm-account-avatar">
                  {profile.profileImage ? (
                    <img src={resolveImage(profile.profileImage)} alt="Profile" />
                  ) : (
                    <i className="fa-solid fa-user"></i>
                  )}
                </div>
                <div className="fm-account-meta min-w-0 flex-grow-1">
                  <h1 className="text-truncate">{displayName}</h1>
                  {hasName ? (
                    <div className="fm-account-phone text-truncate">{displayPhone}</div>
                  ) : null}
                  {profile.email && (hasName || profile.phone) ? (
                    <div className="text-muted text-truncate" style={{ fontSize: '0.76rem' }}>{profile.email}</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-fm-outline flex-shrink-0"
                  onClick={() => openSection('personal')}
                >
                  <i className="fa-solid fa-pen me-1"></i>Edit Profile
                </button>
              </div>

              {/* Quick Access Cards */}
              <div className="fm-quick-grid mb-3">
                <Link to="/orders" className="fm-quick-card text-decoration-none">
                  <span className="fm-quick-icon"><i className="fa-solid fa-box-open"></i></span>
                  <strong>My Orders</strong>
                </Link>
                <button type="button" className="fm-quick-card" onClick={() => openSection('addresses')}>
                  <span className="fm-quick-icon"><i className="fa-solid fa-location-dot"></i></span>
                  <strong>Saved Addresses</strong>
                </button>
                <button type="button" className="fm-quick-card" onClick={() => openSection('support')}>
                  <span className="fm-quick-icon"><i className="fa-solid fa-headset"></i></span>
                  <strong>Help &amp; Support</strong>
                </button>
              </div>

              {/* 13 Account Options */}
              <div className="fm-account-list">
                {ACCOUNT_OPTIONS.map(row => (
                  row.to ? (
                    <Link key={row.key} to={row.to} className="fm-account-row">
                      <span className="fm-account-row-icon">
                        <i className={`fa-solid ${row.icon}`}></i>
                      </span>
                      <span className="fm-account-row-text">
                        <strong>{row.label}</strong>
                        <small>{row.sub}</small>
                      </span>
                      <i className="fa-solid fa-chevron-right fm-account-chevron"></i>
                    </Link>
                  ) : (
                    <button
                      key={row.key}
                      type="button"
                      className="fm-account-row"
                      onClick={() => openSection(row.key)}
                    >
                      <span className="fm-account-row-icon">
                        <i className={`fa-solid ${row.icon}`}></i>
                      </span>
                      <span className="fm-account-row-text">
                        <strong>{row.label}</strong>
                        <small>{row.sub}</small>
                      </span>
                      <i className="fa-solid fa-chevron-right fm-account-chevron"></i>
                    </button>
                  )
                ))}

                <button
                  type="button"
                  className="fm-account-row fm-account-logout"
                  onClick={() => setShowLogoutConfirm(true)}
                >
                  <span className="fm-account-row-icon danger">
                    <i className="fa-solid fa-right-from-bracket"></i>
                  </span>
                  <span className="fm-account-row-text">
                    <strong>Logout</strong>
                    <small>Sign out of your FreshMeat session</small>
                  </span>
                  <i className="fa-solid fa-chevron-right fm-account-chevron"></i>
                </button>
              </div>
            </>
          ) : null}

          {activeSection !== 'hub' && profile ? (
            <>
              <div className="fm-acc-subhead">
                <button type="button" className="fm-acc-back-btn" onClick={() => openSection('hub')}>
                  <i className="fa-solid fa-arrow-left me-2"></i>Back
                </button>
                <h1 className="fm-acc-subhead-title">{SECTION_TITLES[activeSection] || 'Account'}</h1>
              </div>
              {renderSectionBody()}
            </>
          ) : null}
        </div>
      </div>

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm ? (
        <div className="fm-confirm-backdrop" role="dialog" aria-modal="true" aria-labelledby="logout-confirm-title">
          <div className="fm-confirm-dialog">
            <h4 id="logout-confirm-title" className="h6 fw-bold mb-2">Confirm Logout</h4>
            <p className="small text-muted mb-3">
              Are you sure you want to sign out of your FreshMeat account?
            </p>
            <div className="d-flex justify-content-end gap-2">
              <button type="button" className="btn btn-sm btn-light border" onClick={() => setShowLogoutConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={confirmLogout}>
                Yes, Logout
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CustomerBottomNav />
    </div>
  );
}

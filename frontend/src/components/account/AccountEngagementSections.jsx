import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiCall } from '../../lib/api';
import { fmtDate, fmtDateOnly, fmtMoney } from '../../lib/format';
import { customerOrderStatusLabel } from '../../lib/orderStatus';
import { showToast } from '../../lib/toast';
import Spinner from '../Spinner';
import EmptyState from '../EmptyState';

export function AccountCouponsSection() {
  const [offers, setOffers] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiCall('/api/offers/public')
      .then(res => setOffers(res.data || []))
      .catch(e => { setError(e.message || 'Could not load offers'); setOffers([]); });
  }, []);

  function copyCode(code) {
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => showToast(`Copied code ${code}`)).catch(() => showToast(`Code: ${code}`));
    } else {
      showToast(`Coupon code: ${code}`);
    }
  }

  if (offers === null) return <Spinner className="mt-3" />;
  if (error) return <EmptyState icon="fa-triangle-exclamation" title={error} />;
  if (!offers.length) {
    return <EmptyState icon="fa-tags" title="No active coupons right now" text="Check back soon for fresh deals and seasonal discounts." />;
  }

  return (
    <div className="d-flex flex-column gap-3">
      {offers.map(o => (
        <div className="fm-acc-card fm-coupon-card" key={o.id}>
          <div className="d-flex justify-content-between align-items-start gap-3">
            <div>
              <span className="fm-coupon-code">{o.code}</span>
              <h3 className="h6 fw-bold mt-2 mb-1">{o.title}</h3>
              {o.description ? <p className="small text-muted mb-2">{o.description}</p> : null}
              <div className="small text-muted">
                {o.minOrderAmount ? <span>Min order {fmtMoney(o.minOrderAmount)} &bull; </span> : null}
                {o.validUntil ? <span>Valid till {fmtDateOnly(o.validUntil)}</span> : <span>Limited time offer</span>}
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-fm-outline flex-shrink-0" onClick={() => copyCode(o.code)}>
              <i className="fa-regular fa-copy me-1"></i>Copy
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AccountNotificationsSection() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      apiCall('/api/orders/my-orders').catch(() => ({ data: [] })),
      apiCall('/api/offers/public').catch(() => ({ data: [] }))
    ])
      .then(([ordersRes, offersRes]) => {
        const list = [];
        (ordersRes.data || []).slice(0, 10).forEach(o => {
          list.push({
            id: `order-${o.id}`,
            icon: 'fa-box-open',
            title: `Order #${o.orderNumber} — ${customerOrderStatusLabel(o.status)}`,
            body: `${(o.items || []).length} item(s) • Total ${fmtMoney(o.grandTotal)}`,
            time: o.updatedAt || o.createdAt,
            to: `/order-tracking?id=${o.id}`
          });
        });
        (offersRes.data || []).slice(0, 5).forEach(of => {
          list.push({
            id: `offer-${of.id}`,
            icon: 'fa-tag',
            title: `Offer: ${of.title}`,
            body: `Use code ${of.code} at checkout`,
            time: of.validFrom || of.createdAt,
            to: '/account?section=coupons'
          });
        });
        setItems(list);
      })
      .catch(e => { setError(e.message || 'Could not load notifications'); setItems([]); });
  }, []);

  if (items === null) return <Spinner className="mt-3" />;
  if (error) return <EmptyState icon="fa-triangle-exclamation" title={error} />;
  if (!items.length) {
    return <EmptyState icon="fa-bell" title="No notifications yet" text="Order updates and new offers will appear here." />;
  }

  return (
    <div className="d-flex flex-column gap-2">
      {items.map(n => (
        <Link to={n.to} className="fm-acc-card text-decoration-none text-dark d-flex gap-3 align-items-start" key={n.id}>
          <span className="fm-account-row-icon flex-shrink-0">
            <i className={`fa-solid ${n.icon}`}></i>
          </span>
          <div className="flex-grow-1 min-w-0">
            <div className="fw-bold small">{n.title}</div>
            <div className="small text-muted">{n.body}</div>
            {n.time ? <div className="text-muted mt-1" style={{ fontSize: '0.72rem' }}>{fmtDate(n.time)}</div> : null}
          </div>
          <i className="fa-solid fa-chevron-right fm-account-chevron align-self-center"></i>
        </Link>
      ))}
    </div>
  );
}

export function AccountSupportSection() {
  const [cs, setCs] = useState(undefined);

  useEffect(() => {
    apiCall('/api/contact-settings')
      .then(res => setCs(res && res.data ? res.data : {}))
      .catch(() => setCs({}));
  }, []);

  if (cs === undefined) return <Spinner className="mt-3" />;

  const rawPhone = (cs.phone || '').trim();
  const digits = rawPhone.replace(/\D+/g, '');
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  const email = (cs.email || '').trim();

  return (
    <div className="d-flex flex-column gap-3">
      <div className="fm-acc-card">
        <h3 className="h6 fw-bold mb-1">Need Help With an Order?</h3>
        <p className="small text-muted mb-3">Reach out to the FreshMeat store support team directly.</p>
        <div className="d-flex flex-wrap gap-2">
          {rawPhone ? (
            <a href={`tel:${rawPhone}`} className="btn btn-fm btn-sm">
              <i className="fa-solid fa-phone me-2"></i>Call Support
            </a>
          ) : null}
          {waNumber ? (
            <a
              href={`https://wa.me/${waNumber}?text=${encodeURIComponent('Hi FreshMeat Support, I need help with my account/order.')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-success btn-sm"
            >
              <i className="fa-brands fa-whatsapp me-2"></i>WhatsApp
            </a>
          ) : null}
          {email ? (
            <a href={`mailto:${email}`} className="btn btn-fm-outline btn-sm">
              <i className="fa-solid fa-envelope me-2"></i>Email Us
            </a>
          ) : null}
        </div>
      </div>

      <div className="fm-acc-card">
        <h3 className="h6 fw-bold mb-3">Store Contact Details</h3>
        <ul className="list-unstyled small text-muted mb-0 d-flex flex-column gap-2">
          {cs.address ? <li><i className="fa-solid fa-location-dot me-2 text-danger"></i>{cs.address}</li> : null}
          {rawPhone ? <li><i className="fa-solid fa-phone me-2 text-danger"></i>{rawPhone}</li> : null}
          {email ? <li><i className="fa-solid fa-envelope me-2 text-danger"></i>{email}</li> : null}
          {cs.businessHours ? <li><i className="fa-solid fa-clock me-2 text-danger"></i>{cs.businessHours}</li> : null}
        </ul>
      </div>
    </div>
  );
}

export function AccountFeedbackSection() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    const text = message.trim();
    if (!text) {
      showToast('Please enter your feedback', 'warning');
      return;
    }
    setBusy(true);
    try {
      await apiCall('/api/contact/messages', {
        method: 'POST',
        body: { message: text }
      });
      setMessage('');
      setDone(true);
      showToast('Thank you for your feedback!');
    } catch (err) {
      showToast(err.message || 'Could not submit feedback', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fm-acc-card">
      <h3 className="h6 fw-bold mb-1">Share Your Feedback</h3>
      <p className="small text-muted mb-3">Tell us about your FreshMeat experience, cut quality, or delivery.</p>
      {done ? (
        <div className="alert alert-success py-2 small mb-3">
          <i className="fa-solid fa-circle-check me-2"></i>Your feedback has been sent to our team. Thank you!
        </div>
      ) : null}
      <form onSubmit={onSubmit}>
        <div className="mb-3">
          <textarea
            className="form-control form-control-fm"
            rows={4}
            maxLength={2000}
            placeholder="Write your feedback or suggestion..."
            value={message}
            onChange={e => { setMessage(e.target.value); setDone(false); }}
            required
          />
        </div>
        <button type="submit" className="btn btn-fm" disabled={busy}>
          {busy ? 'Submitting...' : 'Submit Feedback'}
        </button>
      </form>
    </div>
  );
}

export function AccountAboutSection() {
  const [cs, setCs] = useState(null);
  const [ss, setSs] = useState(null);

  useEffect(() => {
    apiCall('/api/contact-settings').then(r => setCs(r?.data || null)).catch(() => {});
    apiCall('/api/site-settings').then(r => setSs(r?.data || null)).catch(() => {});
  }, []);

  return (
    <div className="d-flex flex-column gap-3">
      <div className="fm-acc-card">
        <h3 className="h5 fw-bold mb-2" style={{ color: '#A3080C' }}>Fresh<span style={{ color: '#D4A853' }}>Meat</span></h3>
        <p className="small text-muted mb-3">
          {(cs && cs.businessDescription) || 'Fresh Cuts. Honest Prices. Delivered Fast. We bring premium quality meat, hygienically processed and delivered fresh to your doorstep.'}
        </p>
        <div className="row g-2 text-center">
          <div className="col-6">
            <div className="p-3 rounded-3" style={{ background: '#FAF7F2' }}>
              <div className="fw-bold fs-5" style={{ color: '#A3080C' }}>{(ss && ss.premiumCuts) || '500+'}</div>
              <div className="small text-muted">Premium Cuts</div>
            </div>
          </div>
          <div className="col-6">
            <div className="p-3 rounded-3" style={{ background: '#FAF7F2' }}>
              <div className="fw-bold fs-5" style={{ color: '#A3080C' }}>{(ss && ss.happyCustomers) || '10K+'}</div>
              <div className="small text-muted">Happy Customers</div>
            </div>
          </div>
        </div>
      </div>

      <div className="fm-acc-card">
        <h4 className="h6 fw-bold mb-2">Our Quality Promise</h4>
        <ul className="small text-muted mb-0 ps-3 d-flex flex-column gap-1">
          <li>100% fresh, hygienically cleaned, temperature-controlled cuts</li>
          <li>Zero preservatives and custom cut options tailored to your recipe</li>
          <li>Transparent pricing and reliable doorstep delivery slots</li>
        </ul>
      </div>
    </div>
  );
}

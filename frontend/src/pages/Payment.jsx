import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { fmtMoney } from '../lib/format';
import { showToast } from '../lib/toast';
import Spinner from '../components/Spinner';
import OrderSuccessModal from '../components/OrderSuccessModal';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const UPI_APPS = [
  { id: 'UPI_GPAY', label: 'Google Pay', sub: 'Pay via GPay UPI', icon: 'fa-brands fa-google-pay' },
  { id: 'UPI_PHONEPE', label: 'PhonePe', sub: 'Pay via PhonePe UPI', icon: 'fa-solid fa-mobile-screen-button' },
  { id: 'UPI_PAYTM', label: 'Paytm', sub: 'Pay via Paytm UPI', icon: 'fa-solid fa-wallet' },
  { id: 'UPI', label: 'Other UPI Apps', sub: 'BHIM, Amazon Pay & more', icon: 'fa-solid fa-qrcode' }
];

const OTHER_ONLINE_METHODS = [
  { id: 'CREDIT_CARD', label: 'Credit Card', sub: 'Visa, Mastercard, RuPay, Amex', icon: 'fa-regular fa-credit-card' },
  { id: 'DEBIT_CARD', label: 'Debit Card', sub: 'All major bank debit cards', icon: 'fa-solid fa-credit-card' },
  { id: 'NET_BANKING', label: 'Net Banking', sub: 'HDFC, ICICI, SBI, Axis & more', icon: 'fa-solid fa-building-columns' }
];

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return 'FM-' + crypto.randomUUID();
  }
  return 'FM-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

function loadRazorpayScript() {
  return new Promise(resolve => {
    if (window.Razorpay) { resolve(true); return; }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function Payment() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const existingOrderId = searchParams.get('order');
  const stateAddrId = location.state && location.state.selectedAddressId ? location.state.selectedAddressId : null;

  const { user, logout } = useAuth();
  const { refresh } = useCart();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cart, setCart] = useState(null);
  const [existingOrder, setExistingOrder] = useState(null);
  const [addressId, setAddressId] = useState(null);
  const [gatewayConfig, setGatewayConfig] = useState({
    gateway: 'cod_only',
    onlineEnabled: false,
    codEnabled: false,
    supportedMethods: []
  });

  const [selectedMethod, setSelectedMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [paymentFailureMsg, setPaymentFailureMsg] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);
  const idempotencyKeyRef = useRef(createIdempotencyKey());
  const loadedKeyRef = useRef('');

  const supportedSet = useMemo(
    () => new Set(gatewayConfig.supportedMethods || []),
    [gatewayConfig.supportedMethods]
  );

  const loadData = useCallback(async (forceReload = false) => {
    const loadKey = existingOrderId || 'cart-checkout';
    if (!forceReload && loadedKeyRef.current === loadKey) return;
    loadedKeyRef.current = loadKey;

    setLoading(true);
    setError('');
    try {
      const cfgRes = await apiCall('/api/payments/config');
      const cfg = cfgRes.data || {};
      const methods = Array.isArray(cfg.supportedMethods) ? cfg.supportedMethods : [];
      setGatewayConfig({
        gateway: cfg.gateway || 'cod_only',
        onlineEnabled: Boolean(cfg.onlineEnabled),
        codEnabled: Boolean(cfg.codEnabled),
        supportedMethods: methods,
        razorpayKeyId: cfg.razorpayKeyId || ''
      });

      const supported = new Set(methods);
      if (cfg.onlineEnabled && supported.has('UPI_GPAY')) {
        setSelectedMethod('UPI_GPAY');
      } else if (supported.has('CASH_ON_DELIVERY') && !existingOrderId) {
        setSelectedMethod('CASH_ON_DELIVERY');
      } else {
        setSelectedMethod(methods[0] || '');
      }

      if (existingOrderId) {
        const ordRes = await apiCall('/api/orders/' + existingOrderId);
        const o = ordRes.data;
        if (!o || (o.paymentMethod || '') !== 'ONLINE') {
          setError('This order does not require an online payment.');
          return;
        }
        if (o.status === 'CANCELLED' || o.paymentStatus === 'CANCELLED') {
          setError('This payment was cancelled.');
          return;
        }
        if (o.paymentStatus === 'PAID') {
          setPlacedOrder(o);
        } else if (!cfg.onlineEnabled) {
          setError('Online payment gateway is not configured on the server.');
          return;
        }
        setExistingOrder(o);
        return;
      }

      const [cartRes, addrRes] = await Promise.all([
        apiCall('/api/cart'),
        apiCall('/api/addresses')
      ]);

      const c = cartRes.data;
      if (!c || !(c.items || []).length) {
        setCart(c || { items: [], grandTotal: 0 });
        setError('Your cart is empty. Add items before proceeding to payment.');
        return;
      }
      setCart(c);

      const list = (addrRes.data || []).filter(a => a && a.city && a.pincode);
      let storedAddrId = null;
      try {
        const s = sessionStorage.getItem('fm_selected_address_id');
        storedAddrId = s ? Number(s) : null;
      } catch { /* ignore */ }

      const preferredId = stateAddrId || storedAddrId;
      const chosen = (preferredId && list.find(a => a.id === preferredId))
        || list.find(a => a.isDefault)
        || list[0]
        || null;

      if (!chosen) {
        navigate('/add-address?autodetect=1', { replace: true });
        return;
      }
      setAddressId(chosen.id);
    } catch (e) {
      if (e.status === 401 || e.status === 403) {
        logout();
        navigate('/auth?redirect=' + encodeURIComponent('/payment' + (existingOrderId ? '?order=' + existingOrderId : '')));
        return;
      }
      setError(e.message || 'Could not load payment configuration. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [existingOrderId, stateAddrId, logout, navigate]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const payableAmount = existingOrder
    ? Number(existingOrder.grandTotal || 0)
    : Number((cart && cart.grandTotal) || 0);

  const isCod = selectedMethod === 'CASH_ON_DELIVERY';

  async function handlePayClick() {
    if (busy || placedOrder) return;
    if (!selectedMethod || !supportedSet.has(selectedMethod)) {
      showToast('Please select an available payment method.', 'warning');
      return;
    }

    setPaymentFailureMsg('');

    if (existingOrder) {
      showToast('Please complete payment using the configured payment gateway.', 'info');
      return;
    }

    if (!addressId) {
      navigate('/add-address?autodetect=1');
      return;
    }

    if (isCod) {
      setBusy(true);
      try {
        const res = await apiCall('/api/orders', {
          method: 'POST',
          body: {
            addressId,
            paymentMethod: 'CASH_ON_DELIVERY',
            paymentChannel: 'CASH_ON_DELIVERY',
            couponCode: cart && cart.couponCode ? cart.couponCode : null,
            idempotencyKey: idempotencyKeyRef.current
          }
        });
        await refresh();
        setPlacedOrder(res.data);
      } catch (e) {
        if (e.status === 401) {
          logout();
          navigate('/auth?redirect=' + encodeURIComponent('/payment'));
          return;
        }
        setPaymentFailureMsg(e.message || 'Could not place Cash on Delivery order. Please try again.');
        showToast(e.message || 'Order placement failed', 'error');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!gatewayConfig.onlineEnabled || gatewayConfig.gateway !== 'razorpay') {
      setPaymentFailureMsg('Online payment gateway is not configured. Please choose Cash on Delivery.');
      return;
    }

    setBusy(true);
    try {
      const initRes = await apiCall('/api/payments/initiate', {
        method: 'POST',
        body: {
          addressId,
          paymentChannel: selectedMethod,
          couponCode: cart && cart.couponCode ? cart.couponCode : null,
          idempotencyKey: idempotencyKeyRef.current
        }
      });
      const data = initRes.data || {};
      if (data.alreadyCompleted && data.order) {
        await refresh();
        setPlacedOrder(data.order);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setPaymentFailureMsg('Could not load Razorpay checkout. Please check your connection and retry.');
        setBusy(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: data.razorpayKeyId,
        amount: data.amountInPaise,
        currency: data.currency || 'INR',
        name: 'FreshMeat',
        description: 'FreshMeat Order Payment',
        order_id: data.gatewayOrderId,
        prefill: {
          name: (user && user.name) || '',
          contact: (user && user.phone) || '',
          email: (user && user.email) || ''
        },
        theme: { color: '#A3080C' },
        handler: async function (response) {
          try {
            const verRes = await apiCall('/api/payments/verify', {
              method: 'POST',
              body: {
                sessionToken: data.sessionToken,
                outcome: 'SUCCESS',
                gatewayOrderId: response.razorpay_order_id,
                gatewayPaymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature
              }
            });
            const v = verRes.data || {};
            if (v.verified && v.order) {
              await refresh();
              setPlacedOrder(v.order);
            } else {
              setPaymentFailureMsg(v.message || 'Payment verification failed.');
              idempotencyKeyRef.current = createIdempotencyKey();
            }
          } catch (err) {
            setPaymentFailureMsg(err.message || 'Payment verification failed. Your cart is preserved.');
            idempotencyKeyRef.current = createIdempotencyKey();
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async function () {
            try {
              await apiCall('/api/payments/verify', {
                method: 'POST',
                body: {
                  sessionToken: data.sessionToken,
                  outcome: 'CANCELLED',
                  failureReason: 'Payment cancelled by customer.'
                }
              });
            } catch { /* ignore */ }
            setPaymentFailureMsg('Payment was cancelled. Your cart items are preserved — you can retry anytime.');
            idempotencyKeyRef.current = createIdempotencyKey();
            setBusy(false);
          }
        }
      });
      rzp.on('payment.failed', async function (resp) {
        const reason = (resp && resp.error && resp.error.description) || 'Payment failed at gateway.';
        try {
          await apiCall('/api/payments/verify', {
            method: 'POST',
            body: {
              sessionToken: data.sessionToken,
              outcome: 'FAILED',
              failureReason: reason
            }
          });
        } catch { /* ignore */ }
        setPaymentFailureMsg(reason + ' Your cart items are preserved.');
        idempotencyKeyRef.current = createIdempotencyKey();
        setBusy(false);
      });
      rzp.open();
    } catch (e) {
      if (e.status === 401) {
        logout();
        navigate('/auth?redirect=' + encodeURIComponent('/payment'));
        return;
      }
      setPaymentFailureMsg(e.message || 'Could not initiate payment.');
      showToast(e.message || 'Payment initiation failed', 'error');
      setBusy(false);
    }
  }

  function renderOptionRow(opt) {
    const enabled = supportedSet.has(opt.id);
    const active = selectedMethod === opt.id;
    return (
      <button
        key={opt.id}
        type="button"
        className={'fm-pay-option' + (active ? ' active' : '') + (!enabled ? ' disabled' : '')}
        onClick={() => enabled && setSelectedMethod(opt.id)}
        disabled={!enabled || busy}
      >
        <span className="fm-pay-option-icon">
          <i className={opt.icon}></i>
        </span>
        <span className="fm-pay-option-text">
          <strong>{opt.label}</strong>
          <small>{enabled ? opt.sub : 'Online payment gateway not configured'}</small>
        </span>
        <span className="fm-pay-radio" aria-hidden="true">
          <i className={active ? 'fa-solid fa-circle-dot' : 'fa-regular fa-circle'}></i>
        </span>
      </button>
    );
  }

  return (
    <div className="fm-pay-page">
      {/* 1. FIXED PAYMENT HEADER */}
      <header className="fm-checkout-header">
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={() => navigate(existingOrderId ? '/orders' : '/cart')}
          aria-label="Back"
          disabled={busy}
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <h1 className="fm-checkout-title">Payment Method</h1>
      </header>

      <main className="fm-pay-container">
        {loading ? (
          <div className="py-5 text-center"><Spinner /></div>
        ) : error ? (
          <div className="fm-pay-error-card">
            <div className="fm-pay-error-icon">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h2>Payment Unavailable</h2>
            <p>{error}</p>
            <div className="d-flex justify-content-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn btn-fm-outline btn-sm px-3"
                onClick={() => loadData(true)}
              >
                Retry
              </button>
              <Link to="/cart" className="btn btn-fm btn-sm px-4">
                Back to Cart
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* FINAL PAYABLE AMOUNT */}
            <div className="fm-pay-amount-banner">
              <span>Payable Amount</span>
              <strong>{fmtMoney(payableAmount)}</strong>
            </div>

            {!gatewayConfig.onlineEnabled ? (
              <div className="fm-pay-secure-note mb-3" style={{ justifyContent: 'flex-start' }}>
                <i className="fa-solid fa-circle-info" style={{ color: '#A3080C' }}></i>
                <span>
                  Online payments are currently unavailable. You can place your order using <strong>Cash on Delivery</strong>.
                </span>
              </div>
            ) : null}

            {paymentFailureMsg ? (
              <div className="fm-pay-alert" role="alert">
                <i className="fa-solid fa-circle-exclamation"></i>
                <div>
                  <strong>Payment Not Completed</strong>
                  <p className="mb-0">{paymentFailureMsg}</p>
                </div>
              </div>
            ) : null}

            {/* 2. UPI GROUP */}
            <section className="fm-pay-group">
              <div className="fm-pay-group-head">
                <h2>UPI</h2>
                {gatewayConfig.onlineEnabled ? <span>Instant &amp; Zero Fee</span> : null}
              </div>
              <div className="fm-pay-group-card">
                {UPI_APPS.map(renderOptionRow)}
              </div>
            </section>

            {/* CARDS & NET BANKING */}
            <section className="fm-pay-group">
              <div className="fm-pay-group-head">
                <h2>Cards &amp; Net Banking</h2>
              </div>
              <div className="fm-pay-group-card">
                {OTHER_ONLINE_METHODS.map(renderOptionRow)}
              </div>
            </section>

            {/* CASH ON DELIVERY */}
            {!existingOrder ? (
              <section className="fm-pay-group">
                <div className="fm-pay-group-head">
                  <h2>Pay on Delivery</h2>
                </div>
                <div className="fm-pay-group-card">
                  {renderOptionRow({
                    id: 'CASH_ON_DELIVERY',
                    label: 'Cash on Delivery',
                    sub: 'Pay by cash or UPI at your doorstep',
                    icon: 'fa-solid fa-money-bill-wave'
                  })}
                </div>
              </section>
            ) : null}

            {/* SECURE PAYMENT INFORMATION */}
            <div className="fm-pay-secure-note">
              <i className="fa-solid fa-shield-halved"></i>
              <span>
                100% Secure Payments &middot; 256-bit SSL encrypted. We never store your card or UPI PIN details.
              </span>
            </div>
          </>
        )}
      </main>

      {/* 3. FIXED BOTTOM PAYMENT BUTTON */}
      {!loading && !error && !placedOrder ? (
        <div className="fm-pay-bottom-bar">
          <div className="fm-pay-bottom-inner">
            <button
              type="button"
              className="fm-pay-submit-btn"
              onClick={handlePayClick}
              disabled={busy || !selectedMethod || !supportedSet.has(selectedMethod)}
            >
              {busy ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                  Processing...
                </>
              ) : isCod ? (
                'Place Order'
              ) : (
                `Pay ${fmtMoney(payableAmount)}`
              )}
            </button>
          </div>
        </div>
      ) : null}

      {/* 6. ORDER SUCCESS POPUP */}
      <OrderSuccessModal order={placedOrder} onClose={() => setPlacedOrder(null)} />
    </div>
  );
}

import { useNavigate } from 'react-router-dom';
import { fmtMoney } from '../lib/format';
import { customerOrderStatusLabel } from '../lib/orderStatus';

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', color: '#A3080C' },
  { left: '18%', delay: '0.12s', color: '#16803D' },
  { left: '28%', delay: '0.05s', color: '#D4A853' },
  { left: '40%', delay: '0.18s', color: '#A3080C' },
  { left: '52%', delay: '0.08s', color: '#16803D' },
  { left: '64%', delay: '0.22s', color: '#D4A853' },
  { left: '76%', delay: '0.04s', color: '#A3080C' },
  { left: '88%', delay: '0.15s', color: '#16803D' }
];

export default function OrderSuccessModal({ order, onClose }) {
  const navigate = useNavigate();
  if (!order) return null;

  const isPaid = String(order.paymentStatus || '').toUpperCase() === 'PAID';
  const isCod = String(order.paymentMethod || '').toUpperCase() === 'CASH_ON_DELIVERY';
  const paymentLabel = isPaid ? 'Paid' : (isCod ? 'Pay on Delivery' : String(order.paymentStatus || 'Pending'));
  const orderIdLabel = order.orderNumber || ('#' + order.id);
  const statusLabel = customerOrderStatusLabel(order.status || 'PLACED');

  function handleTrackOrder() {
    if (onClose) onClose();
    navigate(
      '/order-tracking?id=' + order.id + (order.orderNumber ? '&no=' + encodeURIComponent(order.orderNumber) : ''),
      { replace: true }
    );
  }

  function handleContinueShopping() {
    if (onClose) onClose();
    navigate('/', { replace: true });
  }

  return (
    <div className="fm-success-backdrop" role="dialog" aria-modal="true" aria-labelledby="fm-order-success-title">
      <div className="fm-success-card">
        <div className="fm-confetti-layer" aria-hidden="true">
          {CONFETTI_PIECES.map((c, idx) => (
            <span
              key={idx}
              className="fm-confetti-dot"
              style={{ left: c.left, animationDelay: c.delay, backgroundColor: c.color }}
            />
          ))}
        </div>

        <div className="fm-success-check-wrap" aria-hidden="true">
          <svg className="fm-success-check-svg" viewBox="0 0 52 52">
            <circle className="fm-success-check-circle" cx="26" cy="26" r="24" fill="none" />
            <path className="fm-success-check-mark" fill="none" d="M14.5 27.2l7.2 7.2 15.8-15.8" />
          </svg>
        </div>

        <h2 id="fm-order-success-title" className="fm-success-title">Order Successful!</h2>
        <p className="fm-success-sub">Your order has been placed successfully.</p>
        <p className="fm-success-thanks">
          Thank you for choosing FreshMeat. We are preparing your fresh cuts for delivery.
        </p>

        <div className="fm-success-summary">
          <div className="fm-success-row">
            <span>Order ID</span>
            <strong>{orderIdLabel}</strong>
          </div>
          <div className="fm-success-row">
            <span>Order Amount</span>
            <strong>{fmtMoney(order.grandTotal || 0)}</strong>
          </div>
          <div className="fm-success-row">
            <span>Order Status</span>
            <strong className="fm-success-status-pill">{statusLabel}</strong>
          </div>
          <div className="fm-success-row">
            <span>Payment Status</span>
            <strong className={'fm-success-pay-pill ' + (isPaid ? 'is-paid' : 'is-cod')}>
              {paymentLabel}
            </strong>
          </div>
        </div>

        <div className="fm-success-actions">
          <button type="button" className="fm-success-btn-primary" onClick={handleTrackOrder}>
            Track Your Order
          </button>
          <button type="button" className="fm-success-btn-secondary" onClick={handleContinueShopping}>
            Continue Shopping
          </button>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiCall } from '../../lib/api';
import { fmtDate, fmtMoney } from '../../lib/format';
import Spinner from '../Spinner';
import EmptyState from '../EmptyState';

function paymentBadgeStyle(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'PAID' || s === 'VERIFIED') return { background: '#e7f6ec', color: '#047857' };
  if (s === 'FAILED' || s === 'CANCELLED') return { background: '#fee2e2', color: '#b91c1c' };
  return { background: '#fff4e0', color: '#b45309' };
}

export default function AccountPaymentsSection() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  const loadPayments = useCallback(async () => {
    setError('');
    try {
      const res = await apiCall('/api/payments/my-history');
      setRows(res.data || []);
    } catch (e) {
      setError(e.message || 'Could not load payment history');
      setRows([]);
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  if (rows === null) return <Spinner className="mt-3" />;
  if (error) return <EmptyState icon="fa-triangle-exclamation" title={error} />;
  if (!rows.length) {
    return (
      <EmptyState
        icon="fa-credit-card"
        title="No payment transactions yet"
        text="Your completed and pending order payments will appear here."
        to="/shop"
        actionLabel="Start Shopping"
      />
    );
  }

  return (
    <div className="d-flex flex-column gap-3">
      {rows.map((p, idx) => (
        <div className="fm-acc-card" key={p.orderId || p.transactionRef || idx}>
          <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
            <div>
              <div className="fw-bold small">
                {p.orderNumber ? `Order #${p.orderNumber}` : 'Payment Attempt'}
              </div>
              <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                {fmtDate(p.paidAt || p.createdAt)}
              </div>
            </div>
            <div className="text-end">
              <div className="fw-bold" style={{ color: '#A3080C' }}>{fmtMoney(p.amount || 0)}</div>
              <span className="badge" style={paymentBadgeStyle(p.paymentStatus)}>
                {(p.paymentStatus || 'PENDING').replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="small text-muted d-flex flex-wrap gap-3">
            <span>
              <i className="fa-solid fa-wallet me-1"></i>
              {(p.paymentChannel || p.paymentMethod || 'CASH_ON_DELIVERY').replace(/_/g, ' ')}
            </span>
            {p.transactionRef ? (
              <span className="font-monospace">
                <i className="fa-solid fa-hashtag me-1"></i>{p.transactionRef}
              </span>
            ) : null}
          </div>

          {p.failureReason ? (
            <div className="small text-danger mt-2">{p.failureReason}</div>
          ) : null}

          {p.orderId ? (
            <div className="mt-2 pt-2 border-top d-flex gap-2">
              <Link to={`/order-tracking?id=${p.orderId}`} className="btn btn-sm btn-fm-outline">
                Track Order
              </Link>
              {p.orderStatus !== 'CANCELLED' ? (
                <Link to={`/invoice?order=${p.orderId}`} className="btn btn-sm btn-light border">
                  View Invoice
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

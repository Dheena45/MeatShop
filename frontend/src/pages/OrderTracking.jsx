import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall, downloadFile } from '../lib/api';
import { fmtMoney, fmtDate } from '../lib/format';
import { CUSTOMER_ORDER_STEPS, customerOrderStepIndex, customerOrderStatusClass, customerOrderStatusLabel, isActiveOrderStatus } from '../lib/orderStatus';
import { showToast } from '../lib/toast';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';

const POLL_INTERVAL_MS = 10000;

export default function OrderTracking() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = searchParams.get('id');

  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const fetchOrder = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiCall(`/api/orders/${id}`);
      setOrder(res.data);
      setError('');
    } catch (e) {
      setError((e && e.message) || 'Could not load order tracking.');
    }
  }, [id]);

  useEffect(() => {
    if (!id) {
      navigate('/orders', { replace: true });
      return;
    }
    fetchOrder();
  }, [id, navigate, fetchOrder]);

  // Controlled polling for active orders; cleans up automatically on unmount or terminal state
  useEffect(() => {
    if (!order || !isActiveOrderStatus(order.status)) return undefined;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchOrder();
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [order, fetchOrder]);

  async function handleDownloadInvoice() {
    if (!order || downloading) return;
    setDownloading(true);
    try {
      await downloadFile(
        `/api/orders/${order.id}/invoice/pdf`,
        `FreshMeat-Invoice-${order.orderNumber || order.id}.pdf`
      );
      showToast('Invoice downloaded');
    } catch {
      navigate(`/invoice?order=${order.id}`);
    } finally {
      setDownloading(false);
    }
  }

  const st = order ? String(order.status || '').toUpperCase() : '';
  const cancelled = st === 'CANCELLED';
  const currentIdx = order ? customerOrderStepIndex(st) : -1;

  return (
    <div className="fm-order-page">
      <header className="fm-order-header">
        <button
          type="button"
          className="fm-order-hbtn"
          onClick={() => navigate('/orders')}
          aria-label="Back to Order History"
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <h1 className="fm-order-htitle">Track Order</h1>
        <button
          type="button"
          className="fm-order-hbtn"
          onClick={fetchOrder}
          aria-label="Refresh order status"
          title="Refresh status"
        >
          <i className="fa-solid fa-rotate"></i>
        </button>
      </header>

      <main className="fm-order-scroll">
        <div className="container fm-order-container">
          {error ? (
            <EmptyState icon="fa-triangle-exclamation" title={error} to="/orders" actionLabel="Back to Orders" />
          ) : !order ? (
            <div className="py-5 text-center"><Spinner /></div>
          ) : (
            <div className="d-flex flex-column gap-3">
              {/* Order Header Card */}
              <div className="fm-oh-card">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <div>
                    <div className="small text-muted">Order ID</div>
                    <div className="fm-oh-id">{order.orderNumber || `#${order.id}`}</div>
                    <div className="fm-oh-date">Placed on {fmtDate(order.createdAt)}</div>
                  </div>
                  <span className={'status-badge status-' + customerOrderStatusClass(st)}>
                    {customerOrderStatusLabel(st)}
                  </span>
                </div>
              </div>

              {/* Vertical Order Status Timeline */}
              <div className="fm-oh-card">
                <h2 className="h6 fw-bold mb-3">Order Status Timeline</h2>
                {cancelled ? (
                  <div className="alert alert-danger mb-0 small d-flex align-items-center gap-2">
                    <i className="fa-solid fa-circle-xmark"></i>
                    <span>
                      This order was cancelled.
                      {order.cancellationReason ? ` Reason: ${order.cancellationReason}` : ''}
                    </span>
                  </div>
                ) : (
                  <div className="fm-vtimeline">
                    {CUSTOMER_ORDER_STEPS.map((step, idx) => {
                      const state = idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : 'pending';
                      const icon = state === 'done'
                        ? 'fa-solid fa-check'
                        : state === 'current'
                          ? 'fa-solid fa-circle-dot'
                          : 'fa-regular fa-circle';
                      return (
                        <div className={`fm-vtimeline-step is-${state}`} key={step.key}>
                          <div className="fm-vtimeline-rail">
                            <span className="fm-vtimeline-dot">
                              <i className={icon}></i>
                            </span>
                            {idx < CUSTOMER_ORDER_STEPS.length - 1 ? (
                              <span className="fm-vtimeline-line"></span>
                            ) : null}
                          </div>
                          <div className="fm-vtimeline-content">
                            <div className="fm-vtimeline-label">{step.label}</div>
                            <div className="fm-vtimeline-sub">
                              {state === 'done' ? 'Completed' : state === 'current' ? 'Current stage' : 'Pending'}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Order Snapshot Summary */}
              <div className="fm-oh-card">
                <div className="d-flex justify-content-between small mb-2">
                  <span className="text-muted">Items ({(order.items || []).length})</span>
                  <strong style={{ color: '#A3080C' }}>{fmtMoney(order.grandTotal)}</strong>
                </div>
                <div className="small text-muted">
                  <i className="fa-solid fa-location-dot me-1"></i>
                  {[order.deliveryDoor, order.deliveryArea, order.deliveryCity, order.deliveryPincode].filter(Boolean).join(', ')}
                </div>
                {order.deliverySlot ? (
                  <div className="small text-muted mt-1">
                    <i className="fa-solid fa-clock me-1"></i>Slot: {order.deliverySlot}
                  </div>
                ) : null}
              </div>

              <div className="d-flex flex-wrap gap-2">
                <Link to={`/order-details?id=${order.id}`} className="btn btn-fm-outline flex-grow-1">
                  View Full Details
                </Link>
                {!cancelled ? (
                  <button
                    type="button"
                    className="btn btn-fm flex-grow-1"
                    onClick={handleDownloadInvoice}
                    disabled={downloading}
                  >
                    <i className="fa-solid fa-download me-2"></i>
                    {downloading ? 'Downloading...' : 'Download Invoice'}
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

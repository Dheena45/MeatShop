import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall, downloadFile } from '../lib/api';
import { resolveEntityImage } from '../lib/categoryVisuals';
import { fmtDate, fmtMoney } from '../lib/format';
import { customerOrderStatusClass, customerOrderStatusLabel, isActiveOrderStatus } from '../lib/orderStatus';
import { showToast } from '../lib/toast';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';

export default function OrderDetails() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = searchParams.get('id');

  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!id) {
      navigate('/orders', { replace: true });
      return;
    }
    setError('');
    try {
      const res = await apiCall(`/api/orders/${id}`);
      setOrder(res.data);
    } catch (e) {
      setError((e && e.message) || 'Could not load order details.');
    }
  }, [id, navigate]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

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
  const isActive = order ? isActiveOrderStatus(st) : false;
  const eligibleForInvoice = order ? st !== 'CANCELLED' : false;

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
        <h1 className="fm-order-htitle">Order Details</h1>
        <span style={{ width: 38 }} aria-hidden="true"></span>
      </header>

      <main className="fm-order-scroll">
        <div className="container fm-order-container">
          {error ? (
            <EmptyState icon="fa-triangle-exclamation" title={error} to="/orders" actionLabel="Back to Orders" />
          ) : !order ? (
            <div className="py-5 text-center"><Spinner /></div>
          ) : (
            <div className="d-flex flex-column gap-3">
              {/* Order Summary */}
              <div className="fm-oh-card">
                <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
                  <div>
                    <div className="small text-muted">Order ID</div>
                    <div className="fm-oh-id">{order.orderNumber || `#${order.id}`}</div>
                    <div className="fm-oh-date">{fmtDate(order.createdAt)}</div>
                  </div>
                  <span className={'status-badge status-' + customerOrderStatusClass(st)}>
                    {customerOrderStatusLabel(st)}
                  </span>
                </div>
                {st === 'CANCELLED' && order.cancellationReason ? (
                  <div className="fm-oh-cancel-reason mt-3">
                    <i className="fa-solid fa-circle-info me-1"></i>
                    Cancellation Reason: {order.cancellationReason}
                  </div>
                ) : null}
              </div>

              {/* Ordered Products (Original Order Snapshot) */}
              <div className="fm-oh-card">
                <h2 className="h6 fw-bold mb-3">Ordered Items</h2>
                <div className="fm-oh-items">
                  {(order.items || []).map((item, idx) => (
                    <div className="fm-oh-item" key={item.id || idx}>
                      <img
                        src={resolveEntityImage(item.productImage, item.categoryName, item.productName)}
                        alt={item.productName}
                        onError={e => {
                          e.currentTarget.src = resolveEntityImage('', item.categoryName, item.productName);
                        }}
                      />
                      <div className="fm-oh-item-info">
                        <div className="fm-oh-item-name">{item.productName}</div>
                        <div className="fm-oh-item-meta">
                          Qty: {item.quantity} {(item.unit || 'KG').toUpperCase()}
                          {item.cuttingOption ? ` • ${item.cuttingOption.replace(/_/g, ' ')}` : ''}
                        </div>
                        <div className="fm-oh-item-meta">
                          Price: {fmtMoney(item.pricePerKg)} / {(item.unit || 'KG').toUpperCase()}
                        </div>
                      </div>
                      <div className="fm-oh-item-price">{fmtMoney(item.subtotal)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Original Delivery Address & Contact Snapshot */}
              <div className="fm-oh-card">
                <h2 className="h6 fw-bold mb-2">Delivery Address &amp; Contact</h2>
                <div className="small text-dark fw-medium">
                  {[order.deliveryDoor, order.deliveryStreet, order.deliveryArea].filter(Boolean).join(', ')}
                </div>
                <div className="small text-muted mb-2">
                  {[order.deliveryCity, order.deliveryState, order.deliveryPincode].filter(Boolean).join(', ')}
                </div>
                <div className="small text-muted d-flex flex-column gap-1">
                  <span><i className="fa-solid fa-user me-2"></i>{order.customerName} &bull; {order.customerPhone}</span>
                  {order.deliverySlot ? <span><i className="fa-solid fa-clock me-2"></i>Slot: {order.deliverySlot}</span> : null}
                  {order.notes ? <span><i className="fa-solid fa-note-sticky me-2"></i>Note: {order.notes}</span> : null}
                </div>
              </div>

              {/* Bill Breakdown & Payment */}
              <div className="fm-oh-card">
                <h2 className="h6 fw-bold mb-3">Bill &amp; Payment Summary</h2>
                <div className="small d-flex flex-column gap-2">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Item Total</span>
                    <span>{fmtMoney(order.subtotal)}</span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Delivery Charges</span>
                    <span>{Number(order.deliveryCharge || 0) === 0 ? 'FREE' : fmtMoney(order.deliveryCharge)}</span>
                  </div>
                  {Number(order.discountAmount || 0) > 0 ? (
                    <div className="d-flex justify-content-between text-success">
                      <span>Discount</span>
                      <span>-{fmtMoney(order.discountAmount)}</span>
                    </div>
                  ) : null}
                  {Number(order.tax || 0) > 0 ? (
                    <div className="d-flex justify-content-between">
                      <span className="text-muted">Taxes</span>
                      <span>{fmtMoney(order.tax)}</span>
                    </div>
                  ) : null}
                  <div className="d-flex justify-content-between fw-bold fs-6 pt-2 border-top">
                    <span>Grand Total</span>
                    <span style={{ color: '#A3080C' }}>{fmtMoney(order.grandTotal)}</span>
                  </div>
                </div>

                <hr className="my-3" />

                <div className="small d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <div>
                    <span className="text-muted">Payment Method: </span>
                    <strong>{(order.paymentChannel || order.paymentMethod || 'CASH_ON_DELIVERY').replace(/_/g, ' ')}</strong>
                  </div>
                  <span className={'status-badge status-' + (order.paymentStatus || 'PENDING')}>
                    {(order.paymentStatus || 'PENDING').replace(/_/g, ' ')}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="d-flex flex-wrap gap-2">
                {isActive ? (
                  <Link to={`/order-tracking?id=${order.id}`} className="btn btn-fm flex-grow-1">
                    <i className="fa-solid fa-location-arrow me-2"></i>Track Order
                  </Link>
                ) : null}
                {eligibleForInvoice ? (
                  <button
                    type="button"
                    className="btn btn-fm-outline flex-grow-1"
                    onClick={handleDownloadInvoice}
                    disabled={downloading}
                  >
                    <i className="fa-solid fa-download me-2"></i>
                    {downloading ? 'Downloading...' : 'Download Invoice'}
                  </button>
                ) : null}
                <Link to="/account?section=support" className="btn btn-light border flex-grow-1">
                  <i className="fa-solid fa-headset me-2 text-danger"></i>Need Help
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

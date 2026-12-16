import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiCall, downloadFile } from '../lib/api';
import { resolveEntityImage } from '../lib/categoryVisuals';
import { fmtDate, fmtMoney } from '../lib/format';
import { customerOrderStatusClass, customerOrderStatusLabel, isActiveOrderStatus } from '../lib/orderStatus';
import { reorderToCart } from '../lib/reorder';
import { showToast } from '../lib/toast';
import { useCart } from '../context/CartContext';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';

const TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' }
];

export default function Orders() {
  const navigate = useNavigate();
  const { addItem } = useCart();

  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [reorderingId, setReorderingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  const loadOrders = useCallback(async () => {
    setError('');
    try {
      const res = await apiCall('/api/orders/my-orders');
      const list = Array.isArray(res.data) ? res.data : [];
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setOrders(list);
    } catch (e) {
      setError((e && e.message) || 'Could not load your orders.');
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    if (!orders) return [];
    const q = searchQuery.trim().toLowerCase();
    return orders.filter(o => {
      const st = String(o.status || '').toUpperCase();
      if (activeTab === 'ACTIVE' && !isActiveOrderStatus(st)) return false;
      if (activeTab === 'DELIVERED' && st !== 'DELIVERED') return false;
      if (activeTab === 'CANCELLED' && st !== 'CANCELLED') return false;
      if (!q) return true;
      const inOrderNo = String(o.orderNumber || '').toLowerCase().includes(q)
        || String(o.id || '').includes(q);
      const inItems = (o.items || []).some(it => String(it.productName || '').toLowerCase().includes(q));
      return inOrderNo || inItems;
    });
  }, [orders, activeTab, searchQuery]);

  async function handleReorder(order) {
    if (!order || reorderingId) return;
    setReorderingId(order.id);
    try {
      const { addedCount, unavailableItems, priceChanges } = await reorderToCart(order, addItem);
      if (unavailableItems.length > 0) {
        showToast(`Unavailable items skipped: ${unavailableItems.join(', ')}`, 'warning');
      }
      if (priceChanges.length > 0) {
        const first = priceChanges[0];
        showToast(`Price updated for ${first.name}: ${fmtMoney(first.oldPrice)} → ${fmtMoney(first.newPrice)}`, 'info');
      }
      if (addedCount > 0) {
        showToast(`Added ${addedCount} item${addedCount > 1 ? 's' : ''} to cart`);
        navigate('/cart');
      } else if (unavailableItems.length === 0) {
        showToast('Could not add items to cart', 'warning');
      }
    } finally {
      setReorderingId(null);
    }
  }

  async function handleDownloadInvoice(order) {
    if (!order || downloadingId) return;
    setDownloadingId(order.id);
    try {
      await downloadFile(
        `/api/orders/${order.id}/invoice/pdf`,
        `FreshMeat-Invoice-${order.orderNumber || order.id}.pdf`
      );
      showToast('Invoice downloaded');
    } catch {
      navigate(`/invoice?order=${order.id}`);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="fm-order-page">
      {/* Fixed Simple Header */}
      <header className="fm-order-header">
        <button
          type="button"
          className="fm-order-hbtn"
          onClick={() => navigate('/account')}
          aria-label="Back to Account"
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <h1 className="fm-order-htitle">Order History</h1>
        <button
          type="button"
          className="fm-order-hbtn"
          onClick={() => {
            setSearchOpen(s => !s);
            if (searchOpen) setSearchQuery('');
          }}
          aria-label="Search orders"
        >
          <i className={'fa-solid ' + (searchOpen ? 'fa-xmark' : 'fa-magnifying-glass')}></i>
        </button>
      </header>

      {/* Scrollable Content */}
      <main className="fm-order-scroll">
        <div className="container fm-order-container">
          {searchOpen ? (
            <div className="mb-3">
              <input
                type="search"
                className="form-control form-control-fm"
                placeholder="Search by Order ID or product name..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                autoFocus
              />
            </div>
          ) : null}

          {/* 4 Filter Tabs */}
          <div className="fm-order-tabs mb-3" role="tablist" aria-label="Order status filters">
            {TABS.map(tab => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className={'fm-order-tab' + (activeTab === tab.key ? ' active' : '')}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {orders === null ? (
            <div className="py-5 text-center"><Spinner /></div>
          ) : error ? (
            <div className="fm-acc-card text-center py-4">
              <p className="text-danger small mb-3">{error}</p>
              <button type="button" className="btn btn-sm btn-fm" onClick={loadOrders}>Retry</button>
            </div>
          ) : !orders.length ? (
            <EmptyState
              icon="fa-bag-shopping"
              title="No orders yet"
              text="Your fresh cuts are waiting. Place your first order!"
              to="/shop"
              actionLabel="Start Shopping"
            />
          ) : !filteredOrders.length ? (
            <EmptyState
              icon="fa-magnifying-glass"
              title="No matching orders"
              text="Try a different filter tab or search term."
            />
          ) : (
            <div className="d-flex flex-column gap-3">
              {filteredOrders.map(o => {
                const st = String(o.status || '').toUpperCase();
                const isActive = isActiveOrderStatus(st);
                const isDelivered = st === 'DELIVERED';
                const isCancelled = st === 'CANCELLED';

                return (
                  <article className="fm-oh-card" key={o.id}>
                    <div className="fm-oh-card-head">
                      <div>
                        <div className="fm-oh-id">{o.orderNumber || `#${o.id}`}</div>
                        <div className="fm-oh-date">{fmtDate(o.createdAt)}</div>
                      </div>
                      <span className={'status-badge status-' + customerOrderStatusClass(st)}>
                        {customerOrderStatusLabel(st)}
                      </span>
                    </div>

                    <div className="fm-oh-items">
                      {(o.items || []).map((item, idx) => (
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
                              {item.quantity} {(item.unit || 'KG').toUpperCase()}
                              {item.cuttingOption ? ` • ${item.cuttingOption.replace(/_/g, ' ')}` : ''}
                              {item.pricePerKg ? ` • ${fmtMoney(item.pricePerKg)}/${(item.unit || 'KG').toUpperCase()}` : ''}
                            </div>
                          </div>
                          <div className="fm-oh-item-price">{fmtMoney(item.subtotal)}</div>
                        </div>
                      ))}
                    </div>

                    {isCancelled && o.cancellationReason ? (
                      <div className="fm-oh-cancel-reason">
                        <i className="fa-solid fa-circle-info me-1"></i>
                        Reason: {o.cancellationReason}
                      </div>
                    ) : null}

                    <div className="fm-oh-card-foot">
                      <div>
                        <span className="small text-muted d-block">Total Amount</span>
                        <strong className="fm-oh-total">{fmtMoney(o.grandTotal)}</strong>
                      </div>

                      <div className="d-flex flex-wrap gap-2 justify-content-end">
                        <Link to={`/order-details?id=${o.id}`} className="btn btn-sm btn-fm-outline">
                          View Details
                        </Link>

                        {isActive ? (
                          <Link to={`/order-tracking?id=${o.id}`} className="btn btn-sm btn-fm">
                            <i className="fa-solid fa-location-arrow me-1"></i>Track Order
                          </Link>
                        ) : null}

                        {isDelivered ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-fm"
                              onClick={() => handleReorder(o)}
                              disabled={reorderingId === o.id}
                            >
                              <i className="fa-solid fa-rotate-right me-1"></i>
                              {reorderingId === o.id ? 'Adding...' : 'Reorder'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-fm-outline"
                              onClick={() => handleDownloadInvoice(o)}
                              disabled={downloadingId === o.id}
                            >
                              <i className="fa-solid fa-download me-1"></i>
                              {downloadingId === o.id ? 'Downloading...' : 'Download Invoice'}
                            </button>
                          </>
                        ) : null}

                        {isCancelled ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-fm"
                            onClick={() => handleReorder(o)}
                            disabled={reorderingId === o.id}
                          >
                            <i className="fa-solid fa-rotate-right me-1"></i>
                            {reorderingId === o.id ? 'Adding...' : 'Order Again'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

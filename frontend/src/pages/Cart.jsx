import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { fallbackImageFor, resolveEntityImage } from '../lib/categoryVisuals';
import { effectivePrice, fmtMoney } from '../lib/format';
import { showToast } from '../lib/toast';
import Spinner from '../components/Spinner';
import EmptyState from '../components/EmptyState';
import { useCart } from '../context/CartContext';
import { useDeliveryLocation } from '../context/LocationContext';

const ADDRESS_ICON = {
  Home: 'fa-house',
  Work: 'fa-briefcase',
  Hotel: 'fa-hotel',
  Other: 'fa-location-dot'
};

export default function Cart() {
  const location = useLocation();
  const navigate = useNavigate();
  const { setCart, refresh, addItem } = useCart();
  const { locationLabel, setConfirmedLocation } = useDeliveryLocation();

  const [cart, setLocalCart] = useState(null);
  const [error, setError] = useState('');
  const [busyItemId, setBusyItemId] = useState(null);

  // Related products ("You Might Also Like")
  const [catalog, setCatalog] = useState([]);
  const [addingRelId, setAddingRelId] = useState(null);

  // Coupons & Offers
  const [offers, setOffers] = useState([]);
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);

  // Delivery Addresses
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(() => {
    const stateId = location.state && location.state.selectedAddressId;
    if (stateId) return Number(stateId);
    try {
      const stored = sessionStorage.getItem('fm_selected_address_id');
      return stored ? Number(stored) : null;
    } catch {
      return null;
    }
  });
  const [addressSheetOpen, setAddressSheetOpen] = useState(false);
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    doorNumber: '',
    street: '',
    area: '',
    city: '',
    state: '',
    pincode: '',
    isDefault: true
  });
  const [savingAddr, setSavingAddr] = useState(false);

  const loadCart = useCallback(async () => {
    try {
      const res = await apiCall('/api/cart');
      setLocalCart(res.data);
      setCart(res.data);
    } catch (e) {
      if (e.status === 401) {
        navigate('/auth?redirect=' + encodeURIComponent('/cart'));
        return;
      }
      setError(e.message || 'Unable to load cart');
    }
  }, [navigate, setCart]);

  const loadAddresses = useCallback(async () => {
    try {
      const res = await apiCall('/api/addresses');
      const list = (res.data || []).filter(a => a && a.city && a.pincode);
      setAddresses(list);
      const stateId = location.state && location.state.selectedAddressId;
      if (stateId && list.some(x => x.id === Number(stateId))) {
        setSelectedAddressId(Number(stateId));
        try { sessionStorage.setItem('fm_selected_address_id', String(stateId)); } catch { /* ignore */ }
      } else {
        setSelectedAddressId(prev => (prev && list.some(x => x.id === prev) ? prev : null));
      }
    } catch { /* ignore */ }
  }, [location.state]);

  useEffect(() => {
    loadCart();
    loadAddresses();
    apiCall('/api/products?size=30&sort=popularity')
      .then(res => setCatalog((res.data && res.data.content) || []))
      .catch(() => setCatalog([]));
    apiCall('/api/offers/public')
      .then(res => setOffers(res.data || []))
      .catch(() => setOffers([]));
  }, [loadCart, loadAddresses]);

  async function changeQty(item, delta) {
    if (busyItemId === item.id) return;
    const newQty = Number(item.quantity || 0) + delta;
    const minQty = Number(item.minOrderQty) || 1;
    const stock = Number(item.availableStock || 0);

    if (delta > 0 && newQty > stock) {
      showToast(`Only ${stock} ${(item.unit || 'KG').toUpperCase()} available in stock`, 'error');
      return;
    }

    setBusyItemId(item.id);
    try {
      if (newQty <= 0 || (delta < 0 && newQty < minQty)) {
        await apiCall('/api/cart/items/' + item.id, { method: 'DELETE' });
        showToast('Item removed from cart');
        await loadCart();
        refresh();
      } else {
        const res = await apiCall('/api/cart/items/' + item.id, {
          method: 'PUT',
          body: { quantity: newQty }
        });
        setLocalCart(res.data);
        setCart(res.data);
        refresh();
      }
    } catch (err) {
      showToast((err && err.message) || 'Could not update cart', 'error');
    } finally {
      setBusyItemId(null);
    }
  }

  async function removeItem(itemId) {
    if (busyItemId === itemId) return;
    setBusyItemId(itemId);
    try {
      await apiCall('/api/cart/items/' + itemId, { method: 'DELETE' });
      showToast('Item removed');
      await loadCart();
      refresh();
    } catch (err) {
      showToast((err && err.message) || 'Could not remove item', 'error');
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleAddRelated(product) {
    if (addingRelId === product.id) return;
    setAddingRelId(product.id);
    let cuttingOption;
    try {
      const detail = await apiCall('/api/products/' + product.id);
      const options = (detail.data && detail.data.cuttingOptions) || [];
      cuttingOption = options.length > 0 ? options[0] : undefined;
    } catch { /* ignore */ }

    try {
      const res = await addItem(product.id, Number(product.minOrderQty || 1), cuttingOption);
      if (res && res.data) {
        setLocalCart(res.data);
      } else {
        await loadCart();
      }
      showToast('Added to cart');
    } catch (err) {
      showToast((err && err.message) || 'Could not add item', 'error');
    } finally {
      setAddingRelId(null);
    }
  }

  async function handleApplyCoupon(codeToApply) {
    const code = (codeToApply != null ? codeToApply : couponInput).trim();
    if (!code || couponBusy) return;
    setCouponBusy(true);
    try {
      const res = await apiCall('/api/cart/coupon', {
        method: 'POST',
        body: { code }
      });
      setLocalCart(res.data);
      setCart(res.data);
      setCouponInput('');
      showToast(`Coupon "${code.toUpperCase()}" applied!`);
    } catch (err) {
      showToast((err && err.message) || 'Invalid or ineligible coupon', 'error');
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleRemoveCoupon() {
    if (couponBusy) return;
    setCouponBusy(true);
    try {
      const res = await apiCall('/api/cart/coupon', { method: 'DELETE' });
      setLocalCart(res.data);
      setCart(res.data);
      showToast('Coupon removed');
    } catch (err) {
      showToast((err && err.message) || 'Could not remove coupon', 'error');
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleSaveAddress(e) {
    e.preventDefault();
    if (savingAddr) return;
    const payload = {
      label: addrForm.label.trim() || 'Home',
      doorNumber: addrForm.doorNumber.trim(),
      street: addrForm.street.trim(),
      area: addrForm.area.trim(),
      city: addrForm.city.trim(),
      state: addrForm.state.trim(),
      pincode: addrForm.pincode.trim(),
      isDefault: Boolean(addrForm.isDefault)
    };
    if (!payload.doorNumber || !payload.street || !payload.area || !payload.city || !payload.state || !payload.pincode) {
      showToast('Please fill all address fields', 'warning');
      return;
    }
    if (!/^\d{6}$/.test(payload.pincode)) {
      showToast('Pincode must be 6 digits', 'warning');
      return;
    }
    setSavingAddr(true);
    try {
      const res = await apiCall('/api/addresses', { method: 'POST', body: payload });
      const created = res.data;
      await loadAddresses();
      if (created && created.id) setSelectedAddressId(created.id);
      setShowAddAddress(false);
      setAddrForm({ label: 'Home', doorNumber: '', street: '', area: '', city: '', state: '', pincode: '', isDefault: true });
      showToast('Delivery address saved');
    } catch (err) {
      showToast((err && err.message) || 'Could not save address', 'error');
    } finally {
      setSavingAddr(false);
    }
  }

  async function handleShare() {
    // Share public store link only — never expose private cart/customer URLs
    const publicShopUrl = window.location.origin + '/shop';
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'FreshMeat — Fresh Cuts Delivered',
          text: 'Order farm-fresh meat and seafood on FreshMeat',
          url: publicShopUrl
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(publicShopUrl);
      showToast('FreshMeat link copied!');
    } catch {
      showToast('Copy link: ' + publicShopUrl, 'info');
    }
  }

  function selectAddressForCheckout(addrId) {
    setSelectedAddressId(addrId);
    setAddressSheetOpen(false);
    const chosen = addresses.find(a => a.id === addrId);
    if (chosen) {
      const locText = [chosen.area, chosen.city, chosen.pincode].filter(Boolean).join(', ');
      try {
        sessionStorage.setItem('fm_selected_address_id', String(addrId));
      } catch { /* ignore */ }
      if (locText) setConfirmedLocation(locText, { latitude: chosen.latitude, longitude: chosen.longitude });
    }
  }

  function handleChooseAddressClick() {
    if (addresses.length > 0) {
      setAddressSheetOpen(true);
    } else {
      navigate('/add-address?autodetect=1');
    }
  }

  function handleCheckoutProceed() {
    if (!cart || !(cart.items || []).length) return;
    if (!selectedAddress) {
      handleChooseAddressClick();
      return;
    }
    try {
      sessionStorage.setItem('fm_selected_address_id', String(selectedAddress.id));
    } catch { /* ignore */ }
    navigate('/payment', { state: { selectedAddressId: selectedAddress.id } });
  }

  const items = useMemo(() => (cart && cart.items) || [], [cart]);

  // Complementary product recommendations based on cart categories
  const relatedProducts = useMemo(() => {
    if (!catalog.length || !items.length) return [];
    const inCartIds = new Set(items.map(i => Number(i.productId)));
    const cartCats = items.map(i => String(i.categoryName || i.productName || '').toLowerCase()).join(' ');

    const wantsChicken = cartCats.includes('chicken');
    const wantsFish = cartCats.includes('fish') || cartCats.includes('seafood') || cartCats.includes('prawn');
    const wantsMutton = cartCats.includes('mutton') || cartCats.includes('goat');

    const candidates = catalog.filter(p =>
      !inCartIds.has(Number(p.id)) && p.available && Number(p.stockQuantity || 0) > 0
    );

    const scored = candidates.map(p => {
      const cat = String(p.categoryName || '').toLowerCase();
      const name = String(p.name || '').toLowerCase();
      let score = 0;
      if (wantsChicken && (cat.includes('chicken') || cat.includes('egg') || cat.includes('ready'))) score += 3;
      if (wantsFish && (cat.includes('fish') || cat.includes('seafood') || name.includes('prawn'))) score += 3;
      if (wantsMutton && (cat.includes('mutton') || cat.includes('special'))) score += 3;
      if (Number(p.discountPercent || 0) > 0) score += 1;
      return { p, score };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .map(x => x.p)
      .slice(0, 6);
  }, [catalog, items]);

  const selectedAddress = addresses.find(a => a.id === selectedAddressId) || null;
  const deliveryLocationText = selectedAddress
    ? [selectedAddress.area, selectedAddress.city, selectedAddress.pincode].filter(Boolean).join(', ')
    : locationLabel;

  const threshold = Number((cart && cart.freeDeliveryThreshold) || 0);
  const subtotalAfterDiscount = Math.max(0, Number((cart && cart.subtotal) || 0) - Number((cart && cart.discount) || 0) - Number((cart && cart.couponDiscount) || 0));
  const qualifiesFree = Boolean(cart && cart.qualifiesFreeDelivery);
  const amountForFree = threshold > 0 ? Math.max(0, threshold - subtotalAfterDiscount) : 0;

  const couponOffers = offers.filter(o => o.code && o.code.trim() !== '');

  return (
    <div className="fm-cart-root">
      {/* 1. FIXED CHECKOUT HEADER */}
      <header className="fm-checkout-header">
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={() => navigate('/shop')}
          aria-label="Back to Shop"
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <h1 className="fm-checkout-title">Checkout</h1>
        <Link to="/shop" className="fm-mheader-btn" aria-label="Search products">
          <i className="fa-solid fa-magnifying-glass"></i>
        </Link>
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={handleShare}
          aria-label="Share"
        >
          <i className="fa-solid fa-share-nodes"></i>
        </button>
      </header>

      <div className="fm-cart-container">
        {error ? (
          <EmptyState icon="fa-triangle-exclamation" title={error} />
        ) : !cart ? (
          <div className="py-5 text-center"><Spinner /></div>
        ) : items.length === 0 ? (
          /* 10. EMPTY CART */
          <div className="fm-empty-cart-card">
            <div className="fm-empty-cart-art">
              <i className="fa-solid fa-basket-shopping"></i>
            </div>
            <h2>Your cart is empty</h2>
            <p>Add farm-fresh chicken, mutton, fish, or seafood to get started.</p>
            <Link to="/shop" className="btn btn-fm btn-fm-lg px-4">
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="fm-cart-grid">
            {/* LEFT COLUMN: DELIVERY INFO, CART ITEMS, YOU MIGHT ALSO LIKE, COUPONS */}
            <div className="fm-cart-left">
              {/* 2. DELIVERY INFORMATION */}
              <div className="fm-cart-card fm-delivery-banner">
                <div className="fm-delivery-banner-top">
                  <span className="fm-delivery-icon">
                    <i className="fa-solid fa-bolt"></i>
                  </span>
                  <div className="min-width-0 flex-grow-1">
                    <div className="fm-delivery-headline">
                      {cart.totalItems} {cart.totalItems === 1 ? 'item' : 'items'} in cart
                    </div>
                    <div className="fm-delivery-sub">
                      <i className="fa-solid fa-location-dot me-1"></i>
                      <span>{deliveryLocationText}</span>
                    </div>
                  </div>
                </div>
                {threshold > 0 ? (
                  <div className={'fm-free-del-bar ' + (qualifiesFree ? 'is-free' : '')}>
                    {qualifiesFree ? (
                      <>
                        <i className="fa-solid fa-circle-check me-1"></i>
                        You unlocked FREE delivery!
                      </>
                    ) : (
                      <>
                        Add <strong>{fmtMoney(amountForFree)}</strong> more for FREE delivery
                      </>
                    )}
                  </div>
                ) : null}
              </div>

              {/* 3. CART ITEMS */}
              <div className="fm-cart-card">
                <div className="fm-cart-sec-head">
                  <h2>Cart Items</h2>
                  <span>{cart.totalItems} {cart.totalItems === 1 ? 'unit' : 'units'}</span>
                </div>

                <div className="fm-cart-items-list">
                  {items.map(item => {
                    const eff = Number(item.effectiveUnitPrice || item.unitPrice);
                    const original = Number(item.unitPrice || eff);
                    const discounted = original > eff;
                    const discPct = Number(item.discountPercent || 0);
                    const unit = (item.unit || 'KG').toUpperCase();
                    const img = resolveEntityImage(item.productImage, item.categoryName, item.productName);
                    const fallback = fallbackImageFor(item.categoryName, item.productName);
                    const outStock = !item.available || Number(item.availableStock || 0) <= 0;
                    const isBusy = busyItemId === item.id;

                    return (
                      <div className="fm-cart-item-row" key={item.id}>
                        <Link to={'/product-details?id=' + item.productId} className="fm-cart-item-img">
                          <img
                            src={img}
                            alt={item.productName}
                            onError={e => {
                              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                            }}
                          />
                        </Link>

                        <div className="fm-cart-item-info">
                          <Link to={'/product-details?id=' + item.productId} className="fm-cart-item-name">
                            {item.productName}
                          </Link>
                          <div className="fm-cart-item-meta">
                            <span>{item.quantity} {unit}</span>
                            {item.cuttingOption ? (
                              <span className="fm-cart-cut-pill">{item.cuttingOption.replace(/_/g, ' ')}</span>
                            ) : null}
                            {discPct > 0 ? (
                              <span className="fm-cart-off-pill">{Math.round(discPct)}% OFF</span>
                            ) : null}
                          </div>
                          <div className="fm-cart-item-prices">
                            <strong>{fmtMoney(Number(item.subtotal || 0))}</strong>
                            {discounted ? (
                              <span className="fm-cart-item-mrp">{fmtMoney(original * item.quantity)}</span>
                            ) : null}
                          </div>
                          {outStock ? (
                            <div className="text-danger small fw-semibold mt-1">
                              Currently unavailable — please remove
                            </div>
                          ) : null}
                        </div>

                        <div className="fm-cart-item-controls">
                          <div className="fm-qty-stepper">
                            <button
                              type="button"
                              className="fm-qty-btn"
                              onClick={() => changeQty(item, -1)}
                              disabled={isBusy}
                              aria-label="Decrease quantity"
                            >
                              &minus;
                            </button>
                            <span className="fm-qty-val">{item.quantity}</span>
                            <button
                              type="button"
                              className="fm-qty-btn"
                              onClick={() => changeQty(item, 1)}
                              disabled={isBusy || item.quantity >= Number(item.availableStock || 0)}
                              aria-label="Increase quantity"
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            className="fm-cart-remove-btn"
                            onClick={() => removeItem(item.id)}
                            disabled={isBusy}
                            aria-label="Remove item"
                          >
                            <i className="fa-regular fa-trash-can me-1"></i>Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4. YOU MIGHT ALSO LIKE */}
              {relatedProducts.length > 0 ? (
                <div className="fm-cart-card">
                  <div className="fm-cart-sec-head">
                    <h2>You Might Also Like</h2>
                    <Link to="/shop" className="fm-view-all">
                      See All Products <i className="fa-solid fa-chevron-right ms-1"></i>
                    </Link>
                  </div>
                  <div className="fm-related-grid">
                    {relatedProducts.map(p => {
                      const img = resolveEntityImage(p.imageUrl, p.categoryName, p.name);
                      const fallback = fallbackImageFor(p.categoryName, p.name);
                      const price = effectivePrice(p);
                      const weight = `${p.minOrderQty || 1} ${(p.unit || 'KG').toUpperCase()}`;
                      return (
                        <div className="fm-rel-card" key={p.id}>
                          <Link to={'/product-details?id=' + p.id} className="fm-rel-img">
                            <img
                              src={img}
                              alt={p.name}
                              loading="lazy"
                              onError={e => {
                                if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                              }}
                            />
                          </Link>
                          <div className="fm-rel-body">
                            <div className="fm-rel-weight">{weight}</div>
                            <Link to={'/product-details?id=' + p.id} className="fm-rel-name" title={p.name}>
                              {p.name}
                            </Link>
                            <div className="fm-rel-foot">
                              <span className="fm-rel-price">{fmtMoney(price)}</span>
                              <button
                                type="button"
                                className="fm-rel-add"
                                onClick={() => handleAddRelated(p)}
                                disabled={addingRelId === p.id}
                              >
                                {addingRelId === p.id ? '...' : 'ADD'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* 5. COUPONS & OFFERS */}
              <div className="fm-cart-card">
                <div className="fm-cart-sec-head">
                  <h2>Coupons &amp; Offers</h2>
                </div>

                {cart.couponCode ? (
                  <div className="fm-applied-coupon">
                    <div>
                      <strong className="text-success">
                        <i className="fa-solid fa-tag me-1"></i>{cart.couponCode} applied
                      </strong>
                      <div className="small text-muted">
                        You saved {fmtMoney(cart.couponDiscount || 0)} with this coupon
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger"
                      onClick={handleRemoveCoupon}
                      disabled={couponBusy}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <form
                    className="fm-coupon-form"
                    onSubmit={e => { e.preventDefault(); handleApplyCoupon(); }}
                  >
                    <input
                      type="text"
                      placeholder="Enter coupon code"
                      value={couponInput}
                      onChange={e => setCouponInput(e.target.value)}
                      disabled={couponBusy}
                    />
                    <button type="submit" disabled={couponBusy || !couponInput.trim()}>
                      {couponBusy ? 'Applying...' : 'Apply'}
                    </button>
                  </form>
                )}

                {couponOffers.length > 0 ? (
                  <div className="fm-offer-list mt-3">
                    {couponOffers.map(o => (
                      <div className="fm-offer-row" key={o.id}>
                        <div>
                          <div className="fm-offer-code">{o.code}</div>
                          <div className="small fw-semibold">{o.title}</div>
                          {o.description ? <div className="small text-muted">{o.description}</div> : null}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-fm-outline"
                          disabled={couponBusy || cart.couponCode === o.code}
                          onClick={() => handleApplyCoupon(o.code)}
                        >
                          {cart.couponCode === o.code ? 'Applied' : 'Apply'}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            {/* RIGHT COLUMN: DELIVERY ADDRESS, BILL DETAILS, SAVINGS, CHECKOUT BUTTON */}
            <div className="fm-cart-right">
              <div className="fm-cart-sticky-col">
                {/* 8. DELIVERY ADDRESS */}
                <div className="fm-cart-card">
                  <div className="fm-cart-sec-head">
                    <h2>Delivery Address</h2>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => setShowAddAddress(s => !s)}
                    >
                      {showAddAddress ? 'Cancel' : '+ Add New'}
                    </button>
                  </div>

                  {addresses.length > 0 ? (
                    <div className="fm-addr-list">
                      {addresses.map(a => {
                        const active = a.id === selectedAddressId;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            className={'fm-addr-opt' + (active ? ' active' : '')}
                            onClick={() => setSelectedAddressId(a.id)}
                          >
                            <i className={'fa-solid ' + (active ? 'fa-circle-dot' : 'fa-circle') + ' mt-1'}></i>
                            <div className="text-start">
                              <strong>{a.label || 'Address'}</strong>{' '}
                              {a.isDefault ? <span className="badge text-bg-light ms-1">Default</span> : null}
                              <div className="small text-muted">
                                {[a.doorNumber, a.street, a.area, a.city, a.pincode].filter(Boolean).join(', ')}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="small text-muted mb-2">
                      No saved delivery address yet. Add one now or choose at the next step.
                    </p>
                  )}

                  {showAddAddress ? (
                    <form className="row g-2 mt-2 pt-2 border-top" onSubmit={handleSaveAddress}>
                      <div className="col-6">
                        <input type="text" className="form-control form-control-sm" placeholder="Label (Home)"
                          value={addrForm.label} onChange={e => setAddrForm({ ...addrForm, label: e.target.value })} />
                      </div>
                      <div className="col-6">
                        <input type="text" className="form-control form-control-sm" placeholder="Door / Flat No.*"
                          value={addrForm.doorNumber} onChange={e => setAddrForm({ ...addrForm, doorNumber: e.target.value })} />
                      </div>
                      <div className="col-12">
                        <input type="text" className="form-control form-control-sm" placeholder="Street*"
                          value={addrForm.street} onChange={e => setAddrForm({ ...addrForm, street: e.target.value })} />
                      </div>
                      <div className="col-6">
                        <input type="text" className="form-control form-control-sm" placeholder="Area / Locality*"
                          value={addrForm.area} onChange={e => setAddrForm({ ...addrForm, area: e.target.value })} />
                      </div>
                      <div className="col-6">
                        <input type="text" className="form-control form-control-sm" placeholder="City*"
                          value={addrForm.city} onChange={e => setAddrForm({ ...addrForm, city: e.target.value })} />
                      </div>
                      <div className="col-6">
                        <input type="text" className="form-control form-control-sm" placeholder="State*"
                          value={addrForm.state} onChange={e => setAddrForm({ ...addrForm, state: e.target.value })} />
                      </div>
                      <div className="col-6">
                        <input type="tel" inputMode="numeric" maxLength={6} className="form-control form-control-sm" placeholder="6-digit Pincode*"
                          value={addrForm.pincode} onChange={e => setAddrForm({ ...addrForm, pincode: e.target.value.replace(/\D+/g, '').slice(0, 6) })} />
                      </div>
                      <div className="col-12">
                        <button type="submit" className="btn btn-fm btn-sm w-100" disabled={savingAddr}>
                          {savingAddr ? 'Saving...' : 'Save Address'}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>

                {/* 6. BILL DETAILS */}
                <div className="fm-cart-card">
                  <div className="fm-cart-sec-head">
                    <h2>Bill Details</h2>
                  </div>

                  <div className="fm-bill-rows">
                    <div className="fm-bill-row">
                      <span>Items total ({cart.totalItems || 0})</span>
                      <span>{fmtMoney(cart.subtotal || 0)}</span>
                    </div>
                    {Number(cart.discount || 0) > 0 ? (
                      <div className="fm-bill-row savings">
                        <span>Product discounts</span>
                        <span>- {fmtMoney(cart.discount)}</span>
                      </div>
                    ) : null}
                    {Number(cart.couponDiscount || 0) > 0 ? (
                      <div className="fm-bill-row savings">
                        <span>Coupon discount ({cart.couponCode})</span>
                        <span>- {fmtMoney(cart.couponDiscount)}</span>
                      </div>
                    ) : null}
                    <div className="fm-bill-row">
                      <span>Delivery charge</span>
                      <span className={Number(cart.deliveryCharge || 0) === 0 ? 'text-success fw-semibold' : ''}>
                        {Number(cart.deliveryCharge || 0) > 0 ? fmtMoney(cart.deliveryCharge) : 'FREE'}
                      </span>
                    </div>
                    <div className="fm-bill-divider"></div>
                    <div className="fm-bill-total">
                      <span>Grand Total</span>
                      <span>{fmtMoney(cart.grandTotal || 0)}</span>
                    </div>
                  </div>

                  {Number(cart.totalSavings || 0) > 0 ? (
                    <div className="fm-savings-pill">
                      <i className="fa-solid fa-sparkles me-1"></i>
                      Your total savings: <strong>{fmtMoney(cart.totalSavings)}</strong>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className="fm-checkout-cta d-none d-lg-flex"
                    onClick={handleCheckoutProceed}
                    disabled={!items.length}
                  >
                    <span>{fmtMoney(cart.grandTotal || 0)}</span>
                    <span>
                      {selectedAddress ? 'Select Payment Method' : 'Choose address at next step'}{' '}
                      <i className="fa-solid fa-arrow-right ms-1"></i>
                    </span>
                  </button>
                </div>

                {/* CANCELLATION POLICY */}
                <div className="fm-cart-card fm-policy-card">
                  <div className="small fw-semibold mb-1">
                    <i className="fa-regular fa-circle-check me-1 text-success"></i>Cancellation Policy
                  </div>
                  <p className="small text-muted mb-0">
                    Orders can be cancelled before preparation begins. Once freshly cut and packed for dispatch, cancellations are not eligible.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 9. FIXED BOTTOM CHECKOUT SECTION (Mobile & Tablet) */}
      {cart && items.length > 0 ? (
        <div className="fm-fixed-checkout-bar d-lg-none">
          {selectedAddress ? (
            <div className="fm-fixed-addr-strip">
              <div className="fm-fixed-addr-icon">
                <i className={'fa-solid ' + (ADDRESS_ICON[selectedAddress.addressType || selectedAddress.label] || 'fa-house')}></i>
              </div>
              <div className="fm-fixed-addr-text">
                <strong>Delivering to {selectedAddress.addressType || selectedAddress.label || 'Home'}</strong>
                <span>
                  {[selectedAddress.doorNumber, selectedAddress.towerFloor, selectedAddress.street, selectedAddress.area, selectedAddress.city, selectedAddress.pincode]
                    .filter(Boolean).join(', ')}
                </span>
              </div>
              <button
                type="button"
                className="fm-addr-change-btn"
                onClick={() => setAddressSheetOpen(true)}
              >
                Change
              </button>
            </div>
          ) : null}

          <div className="fm-fixed-checkout-inner">
            <div className="fm-fixed-total">
              <small>Grand Total</small>
              <strong>{fmtMoney(cart.grandTotal || 0)}</strong>
            </div>
            <button
              type="button"
              className="fm-fixed-cta-btn"
              onClick={handleCheckoutProceed}
              disabled={!items.length}
            >
              {selectedAddress ? 'Select Payment Method' : 'Choose address at next step'}{' '}
              <i className="fa-solid fa-arrow-right ms-1"></i>
            </button>
          </div>
        </div>
      ) : null}

      {/* ADDRESS SELECTION MODAL / BOTTOM SHEET */}
      {addressSheetOpen ? (
        <>
          <div className="fm-sheet-backdrop" onClick={() => setAddressSheetOpen(false)}></div>
          <div className="fm-addr-sheet" role="dialog" aria-label="Select delivery address">
            <div className="fm-sheet-handle"></div>
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h2 className="h6 fw-bold mb-0">Select delivery address</h2>
              <button type="button" className="btn btn-sm btn-link text-muted p-0" onClick={() => setAddressSheetOpen(false)}>
                Close
              </button>
            </div>

            <button
              type="button"
              className="fm-add-new-addr-row mb-3"
              onClick={() => { setAddressSheetOpen(false); navigate('/add-address?autodetect=1'); }}
            >
              <i className="fa-solid fa-location-crosshairs"></i>
              <span>Use Current Location / Add new address</span>
              <i className="fa-solid fa-chevron-right ms-auto"></i>
            </button>

            <div className="fm-addr-sheet-list">
              {addresses.map(a => {
                const aType = a.addressType || a.label || 'Home';
                const active = a.id === selectedAddressId;
                return (
                  <div
                    key={a.id}
                    className={'fm-addr-opt' + (active ? ' active' : '')}
                    onClick={() => selectAddressForCheckout(a.id)}
                    role="button"
                    tabIndex={0}
                  >
                    <i className={'fa-solid ' + (ADDRESS_ICON[aType] || 'fa-house') + ' mt-1'}></i>
                    <div className="flex-grow-1 text-start">
                      <strong>{aType}</strong>
                      <div className="small text-muted">
                        {[a.doorNumber, a.towerFloor, a.street, a.area, a.city, a.pincode].filter(Boolean).join(', ')}
                      </div>
                      {a.receiverName || a.receiverPhone ? (
                        <div className="small text-muted">
                          {[a.receiverName, a.receiverPhone].filter(Boolean).join(' • ')}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-link text-decoration-none p-0"
                      onClick={e => {
                        e.stopPropagation();
                        setAddressSheetOpen(false);
                        navigate('/add-address', { state: { address: a } });
                      }}
                    >
                      Edit
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { fallbackImageFor, resolveEntityImage } from '../lib/categoryVisuals';
import { fmtMoney, effectivePrice } from '../lib/format';
import { showToast } from '../lib/toast';
import { isWishlisted, toggleWishlistId } from '../lib/wishlist';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function ProductCard({ product, onQuickView }) {
  const navigate = useNavigate();
  const { isLoggedIn } = useAuth();
  const { cart, addItem, updateItem, removeItem } = useCart();
  const [busy, setBusy] = useState(false);
  const [wished, setWished] = useState(() => isWishlisted(product.id));

  const p = product;
  const eff = effectivePrice(p);
  const disc = Number(p.discountPercent || 0);
  const outOfStock = !p.available || Number(p.stockQuantity) <= 0;
  const lowStock = !outOfStock && Number(p.stockQuantity) <= 8;

  const categoryFallback = fallbackImageFor(p.categoryName, p.name);
  const img = resolveEntityImage(p.imageUrl, p.categoryName, p.name);

  const cartItems = (cart && cart.items) || [];
  const matchingItems = cartItems.filter(item => Number(item.productId) === Number(p.id));
  const primaryCartItem = matchingItems.length > 0 ? matchingItems[0] : null;
  const totalInCartQty = matchingItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

  const weightLabel = `${p.minOrderQty || 1} ${(p.unit || 'KG').toUpperCase()}`;
  const hasFreshFlag = typeof p.freshToday === 'boolean';
  const ratingVal = Number(p.avgRating);
  const showRating = Number.isFinite(ratingVal) && ratingVal > 0;

  function onToggleWishlist(e) {
    e.preventDefault();
    e.stopPropagation();
    const added = toggleWishlistId(p.id);
    setWished(added);
    showToast(added ? 'Saved to wishlist' : 'Removed from wishlist', 'info');
  }

  async function handleAdd(e) {
    e.preventDefault();
    e.stopPropagation();
    if (busy || outOfStock) return;
    if (!isLoggedIn) {
      navigate('/auth?redirect=' + encodeURIComponent('/shop'));
      return;
    }
    setBusy(true);
    let cuttingOption;
    try {
      const detail = await apiCall('/api/products/' + p.id);
      const options = (detail.data && detail.data.cuttingOptions) || [];
      cuttingOption = options.length > 0 ? options[0] : undefined;
    } catch { /* ignore */ }

    try {
      await addItem(p.id, Number(p.minOrderQty || 1), cuttingOption);
      showToast('Added to cart');
    } catch (err) {
      showToast((err && err.message) || 'Could not add to cart', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleStep(e, delta) {
    e.preventDefault();
    e.stopPropagation();
    if (busy || !primaryCartItem) return;
    setBusy(true);
    try {
      const nextQty = Number(primaryCartItem.quantity || 0) + delta;
      if (nextQty <= 0) {
        await removeItem(primaryCartItem.id);
      } else {
        await updateItem(primaryCartItem.id, nextQty);
      }
    } catch (err) {
      showToast((err && err.message) || 'Could not update quantity', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      className={'fm-pcard' + (outOfStock ? ' is-oos' : '')}
      onClick={() => navigate('/product-details?id=' + p.id)}
    >
      <div className="fm-pcard-img-wrap">
        <img
          src={img}
          alt={p.name}
          loading="lazy"
          onError={e => {
            if (e.currentTarget.src !== categoryFallback) {
              e.currentTarget.src = categoryFallback;
            }
          }}
        />
        {disc > 0 ? (
          <span className="fm-pcard-disc">{Math.round(disc)}% OFF</span>
        ) : null}
        {hasFreshFlag ? (
          <span className={'fm-pcard-type ' + (p.freshToday ? 'fresh' : 'frozen')}>
            {p.freshToday ? 'Fresh' : 'Frozen'}
          </span>
        ) : null}
        <button
          type="button"
          className={'fm-pcard-wish' + (wished ? ' active' : '')}
          onClick={onToggleWishlist}
          title={wished ? 'Remove from wishlist' : 'Add to wishlist'}
          aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
        >
          <i className={(wished ? 'fa-solid' : 'fa-regular') + ' fa-heart'}></i>
        </button>
        {onQuickView ? (
          <button
            type="button"
            className="fm-pcard-qv"
            onClick={e => { e.stopPropagation(); onQuickView(p.id); }}
            title="Quick View"
            aria-label={`Quick view ${p.name}`}
          >
            <i className="fa-regular fa-eye"></i>
          </button>
        ) : null}
      </div>

      <div className="fm-pcard-body">
        <div className="fm-pcard-meta-row">
          <span className="fm-pcard-weight">{weightLabel}</span>
          {showRating ? (
            <span className="fm-pcard-rating" title={`${ratingVal.toFixed(1)} rating`}>
              <i className="fa-solid fa-star"></i> {ratingVal.toFixed(1)}
            </span>
          ) : null}
        </div>

        <h3 className="fm-pcard-title" title={p.name}>{p.name}</h3>

        <div className="fm-pcard-stock">
          {outOfStock ? (
            <span className="out">Out of stock</span>
          ) : lowStock ? (
            <span className="low">Only {p.stockQuantity} left</span>
          ) : (
            <span className="in">In stock</span>
          )}
        </div>

        <div className="fm-pcard-footer">
          <div className="fm-pcard-prices">
            <span className="fm-pcard-price">{fmtMoney(eff)}</span>
            {disc > 0 ? (
              <span className="fm-pcard-mrp">{fmtMoney(p.pricePerKg)}</span>
            ) : null}
          </div>

          {outOfStock ? (
            <button type="button" className="fm-add-btn disabled" disabled>
              ADD
            </button>
          ) : totalInCartQty > 0 ? (
            <div className="fm-qty-stepper" onClick={e => e.stopPropagation()}>
              <button
                type="button"
                className="fm-qty-btn"
                onClick={e => handleStep(e, -1)}
                disabled={busy}
                aria-label="Decrease quantity"
              >
                &minus;
              </button>
              <span className="fm-qty-val">{totalInCartQty}</span>
              <button
                type="button"
                className="fm-qty-btn"
                onClick={e => handleStep(e, 1)}
                disabled={busy || totalInCartQty >= Number(p.stockQuantity || 999)}
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="fm-add-btn"
              onClick={handleAdd}
              disabled={busy}
            >
              {busy ? '...' : 'ADD'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiCall } from '../../lib/api';
import { resolveEntityImage } from '../../lib/categoryVisuals';
import { effectivePrice, fmtMoney } from '../../lib/format';
import { showToast } from '../../lib/toast';
import { setWishlistIds, syncFavouritesFromServer } from '../../lib/wishlist';
import { useCart } from '../../context/CartContext';
import Spinner from '../Spinner';
import EmptyState from '../EmptyState';

export default function AccountFavouritesSection() {
  const { addItem } = useCart();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const loadFavourites = useCallback(async () => {
    setError('');
    try {
      const products = await syncFavouritesFromServer();
      setItems(products);
    } catch (e) {
      setError(e.message || 'Could not load your favourites');
      setItems([]);
    }
  }, []);

  useEffect(() => {
    loadFavourites();
  }, [loadFavourites]);

  async function handleRemove(productId) {
    if (busyId) return;
    setBusyId(productId);
    try {
      await apiCall(`/api/favourites/${productId}`, { method: 'DELETE' });
      setItems(prev => {
        const next = (prev || []).filter(p => Number(p.id) !== Number(productId));
        setWishlistIds(next.map(p => p.id));
        return next;
      });
      showToast('Removed from favourites', 'info');
    } catch (e) {
      showToast(e.message || 'Could not remove favourite', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddToCart(p) {
    if (busyId) return;
    setBusyId(p.id);
    try {
      const cuttingOption = Array.isArray(p.cuttingOptions) && p.cuttingOptions.length > 0
        ? p.cuttingOptions[0]
        : undefined;
      await addItem(p.id, Number(p.minOrderQty || 1), cuttingOption);
      showToast(`${p.name} added to cart`);
    } catch (e) {
      showToast(e.message || 'Could not add to cart', 'error');
    } finally {
      setBusyId(null);
    }
  }

  if (items === null) return <Spinner className="mt-3" />;
  if (error) return <EmptyState icon="fa-triangle-exclamation" title={error} />;
  if (!items.length) {
    return (
      <EmptyState
        icon="fa-heart"
        title="No favourites saved yet"
        text="Tap the heart icon on any fresh cut in the shop to save it here."
        to="/shop"
        actionLabel="Browse Fresh Cuts"
      />
    );
  }

  return (
    <div className="d-flex flex-column gap-3">
      {items.map(p => {
        const outOfStock = !p.available || Number(p.stockQuantity) <= 0;
        const price = effectivePrice(p);
        return (
          <div className="fm-acc-card" key={p.id}>
            <div className="d-flex gap-3 align-items-center">
              <Link to={`/product-details?id=${p.id}`} className="flex-shrink-0">
                <img
                  src={resolveEntityImage(p.imageUrl, p.categoryName, p.name)}
                  alt={p.name}
                  className="fm-fav-thumb"
                  onError={e => { e.currentTarget.src = resolveEntityImage('', p.categoryName, p.name); }}
                />
              </Link>
              <div className="flex-grow-1 min-w-0">
                <Link to={`/product-details?id=${p.id}`} className="text-decoration-none text-dark">
                  <div className="fw-bold small text-truncate">{p.name}</div>
                </Link>
                <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                  {p.categoryName || 'Fresh Cut'} &bull; {p.minOrderQty || 1} {(p.unit || 'KG').toUpperCase()}
                </div>
                <div className="fw-bold mt-1" style={{ color: '#A3080C' }}>
                  {fmtMoney(price)}
                </div>
              </div>
              <div className="d-flex flex-column gap-2 align-items-end flex-shrink-0">
                <button
                  type="button"
                  className="btn btn-sm btn-fm"
                  disabled={outOfStock || busyId === p.id}
                  onClick={() => handleAddToCart(p)}
                >
                  {outOfStock ? 'Out of Stock' : (busyId === p.id ? 'Adding...' : 'Add to Cart')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-link text-danger p-0 text-decoration-none small"
                  disabled={busyId === p.id}
                  onClick={() => handleRemove(p.id)}
                >
                  <i className="fa-solid fa-trash me-1"></i>Remove
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

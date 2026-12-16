import { apiCall } from './api';
import { isLoggedIn } from './auth';

const STORAGE_KEY = 'fm_wishlist_ids';

export function getWishlistIds() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(Number) : [];
  } catch {
    return [];
  }
}

export function setWishlistIds(ids) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify((ids || []).map(Number)));
  } catch { /* ignore */ }
}

export function isWishlisted(productId) {
  return getWishlistIds().includes(Number(productId));
}

export function toggleWishlistId(productId) {
  const id = Number(productId);
  const current = getWishlistIds();
  const exists = current.includes(id);
  const next = exists ? current.filter(x => x !== id) : [...current, id];
  setWishlistIds(next);

  if (isLoggedIn('customer')) {
    apiCall('/api/favourites/' + id, { method: exists ? 'DELETE' : 'POST' }).catch(() => {});
  }
  return !exists;
}

export async function syncFavouritesFromServer() {
  if (!isLoggedIn('customer')) return [];
  const res = await apiCall('/api/favourites');
  const products = Array.isArray(res && res.data) ? res.data : [];
  setWishlistIds(products.map(p => p.id));
  return products;
}

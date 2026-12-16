const KEY = 'fm_recently_viewed';
const MAX_ITEMS = 10;

export function getRecentlyViewedIds() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(productId) {
  const id = Number(productId);
  if (!Number.isFinite(id) || id <= 0) return;
  const existing = getRecentlyViewedIds().filter(x => x !== id);
  const next = [id, ...existing].slice(0, MAX_ITEMS);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* ignore */ }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiCall } from '../lib/api';
import { fallbackImageFor, resolveEntityImage } from '../lib/categoryVisuals';
import { fmtMoney } from '../lib/format';
import { openQuickView } from '../lib/quickview';
import { showToast } from '../lib/toast';
import EmptyState from '../components/EmptyState';
import ProductCard from '../components/ProductCard';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useDeliveryLocation } from '../context/LocationContext';
import CustomerBottomNav from '../components/CustomerBottomNav';

const PAGE_SIZE = 20;

function pagerItems(current, totalPages) {
  const candidates = new Set([0, totalPages - 1, current - 1, current, current + 1]);
  const pages = [...candidates].filter(p => p >= 0 && p < totalPages).sort((a, b) => a - b);
  const items = [];
  let prev = -1;
  for (const p of pages) {
    if (prev !== -1 && p - prev > 1) items.push('...');
    items.push(p);
    prev = p;
  }
  return items;
}

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isLoggedIn } = useAuth();
  const { cart, count } = useCart();
  const { locationLabel, setConfirmedLocation } = useDeliveryLocation();

  const urlSearch = searchParams.get('search') || '';
  const urlCategory = searchParams.get('category') || '';

  const [search, setSearch] = useState(urlSearch);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(Boolean(urlSearch));
  const [category, setCategory] = useState(urlCategory);
  const [categories, setCategories] = useState([]);
  const [catsError, setCatsError] = useState(false);

  // Filter & sort state
  const [sort, setSort] = useState('newest');
  const [priceRange, setPriceRange] = useState('all'); // all | under300 | 300to600 | above600
  const [typeFilter, setTypeFilter] = useState('all'); // all | fresh | frozen
  const [weightFilter, setWeightFilter] = useState('all'); // all | 1kg | small
  const [offersOnly, setOffersOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [minRating, setMinRating] = useState('');

  // Popover / Bottom-sheet filter state
  const [openMenu, setOpenMenu] = useState(null); // null | 'filters' | 'sort' | 'price' | 'weight'

  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  const [locOpen, setLocOpen] = useState(false);
  const [locInput, setLocInput] = useState('');

  const debounceRef = useRef(null);
  const sidebarRef = useRef(null);
  const prodScrollRef = useRef(null);
  const filterWrapRef = useRef(null);
  const locWrapRef = useRef(null);

  useEffect(() => {
    apiCall('/api/categories')
      .then(res => setCategories(res.data || []))
      .catch(() => setCatsError(true));
  }, []);

  useEffect(() => {
    function onDocClick(e) {
      if (locWrapRef.current && !locWrapRef.current.contains(e.target)) {
        setLocOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    function handleOutside(e) {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const loadProducts = useCallback(async (opts = {}) => {
    const p = opts.page != null ? opts.page : page;
    const q = opts.search != null ? opts.search : search;
    const cat = opts.category != null ? opts.category : category;
    const s = opts.sort != null ? opts.sort : sort;
    const pr = opts.priceRange != null ? opts.priceRange : priceRange;
    const stock = opts.inStockOnly != null ? opts.inStockOnly : inStockOnly;
    const rating = opts.minRating != null ? opts.minRating : minRating;

    setProducts(null);
    setError('');
    const params = new URLSearchParams();
    if (q) params.set('search', q);
    if (cat) params.set('categoryId', cat);
    if (s) params.set('sort', s);
    if (stock) params.set('inStock', 'true');
    if (rating) params.set('minRating', rating);

    if (pr === 'under300') params.set('maxPrice', '300');
    else if (pr === '300to600') {
      params.set('minPrice', '300');
      params.set('maxPrice', '600');
    } else if (pr === 'above600') params.set('minPrice', '600');

    params.set('page', p);
    params.set('size', PAGE_SIZE);
    try {
      const res = await apiCall('/api/products?' + params.toString());
      const data = res.data || {};
      setTotalPages(data.totalPages || 1);
      setTotalElements(data.totalElements != null ? data.totalElements : (data.content || []).length);
      setProducts(data.content || []);
    } catch (e) {
      setError(e.message || 'Error loading products');
      setProducts([]);
    }
  }, [page, search, category, sort, priceRange, inStockOnly, minRating]);

  // Sync when URL search/category changes from Header navigation
  useEffect(() => {
    setSearch(urlSearch);
    setCategory(urlCategory);
    loadProducts({ page: 0, search: urlSearch, category: urlCategory });
    /* eslint-disable-next-line */
  }, [urlSearch, urlCategory]);

  function onSearchChange(value) {
    setSearch(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPage(0);
      loadProducts({ page: 0, search: value });
    }, 320);
  }

  function onCategoryChange(value) {
    setCategory(value);
    setPage(0);
    const nextParams = new URLSearchParams(searchParams);
    if (value) nextParams.set('category', value);
    else nextParams.delete('category');
    setSearchParams(nextParams, { replace: true });
    loadProducts({ page: 0, category: value });
    if (prodScrollRef.current) prodScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function onSortChange(val) {
    setSort(val);
    setPage(0);
    setOpenMenu(null);
    loadProducts({ page: 0, sort: val });
  }

  function onPriceChange(val) {
    setPriceRange(val);
    setPage(0);
    setOpenMenu(null);
    loadProducts({ page: 0, priceRange: val });
  }

  function onToggleStock(val) {
    setInStockOnly(val);
    setPage(0);
    loadProducts({ page: 0, inStockOnly: val });
  }

  function onRatingChange(val) {
    setMinRating(val);
    setPage(0);
    loadProducts({ page: 0, minRating: val });
  }

  function clearAllFilters() {
    setSort('newest');
    setPriceRange('all');
    setTypeFilter('all');
    setWeightFilter('all');
    setOffersOnly(false);
    setInStockOnly(false);
    setMinRating('');
    setSearch('');
    setPage(0);
    setOpenMenu(null);
    loadProducts({ page: 0, search: '', sort: 'newest', priceRange: 'all', inStockOnly: false, minRating: '' });
  }

  function goPage(p) {
    setPage(p);
    loadProducts({ page: p });
    if (prodScrollRef.current) prodScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function saveLocation(e) {
    e.preventDefault();
    const cleaned = locInput.trim();
    if (!cleaned) return;
    setConfirmedLocation(cleaned);
    setLocInput('');
    setLocOpen(false);
    showToast('Delivery location updated');
  }

  async function handleShare() {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'FreshMeat — All Fresh Cuts',
          text: 'Check out fresh cuts on FreshMeat',
          url: shareUrl
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shop link copied to clipboard!');
    } catch {
      showToast('Copy link: ' + shareUrl, 'info');
    }
  }

  const visibleProducts = useMemo(() => {
    if (!products) return null;
    return products.filter(p => {
      if (typeFilter === 'fresh' && p.freshToday !== true) return false;
      if (typeFilter === 'frozen' && p.freshToday !== false) return false;
      if (offersOnly && Number(p.discountPercent || 0) <= 0) return false;
      if (weightFilter === '1kg' && Number(p.minOrderQty || 1) < 1) return false;
      if (weightFilter === 'small' && (p.unit || 'KG').toUpperCase() === 'KG' && Number(p.minOrderQty || 1) >= 1) return false;
      return true;
    });
  }, [products, typeFilter, offersOnly, weightFilter]);

  const activeCategoryObj = categories.find(c => String(c.id) === String(category));
  const activeCategoryTitle = activeCategoryObj ? activeCategoryObj.name : 'All Fresh Cuts';

  const cartItems = (cart && cart.items) || [];
  const showCartBar = cartItems.length > 0;
  const cartTotal = cart ? Number(cart.grandTotal != null ? cart.grandTotal : (cart.subtotal || 0)) : 0;

  const activeFilterCount = (inStockOnly ? 1 : 0) + (minRating ? 1 : 0) + (priceRange !== 'all' ? 1 : 0)
    + (typeFilter !== 'all' ? 1 : 0) + (weightFilter !== 'all' ? 1 : 0) + (offersOnly ? 1 : 0);

  const sortLabels = {
    newest: 'Sort',
    price_asc: 'Price: Low–High',
    price_desc: 'Price: High–Low',
    rating: 'Top Rated',
    popularity: 'Popular'
  };

  const priceLabels = {
    all: 'Price',
    under300: 'Under ₹300',
    '300to600': '₹300–₹600',
    above600: '₹600+'
  };

  const weightLabels = {
    all: 'Weight',
    '1kg': '1 KG+',
    small: 'Packs'
  };

  return (
    <div className="fm-shop-root">
      {/* COMPACT FIXED SHOP HEADER */}
      <header className="fm-shop-mheader">
        <button type="button" className="fm-mheader-btn" onClick={() => navigate('/')} aria-label="Back to Home">
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <div className="fm-mheader-center" ref={locWrapRef}>
          <div className="fm-mheader-title">All Fresh Cuts</div>
          <div className="fm-shop-loc-wrap">
            <button
              type="button"
              className="fm-mheader-loc"
              onClick={() => setLocOpen(o => !o)}
              aria-label="Change delivery location"
            >
              <i className="fa-solid fa-location-dot me-1"></i>
              <span>{locationLabel}</span>
              <i className="fa-solid fa-chevron-down ms-1" style={{ fontSize: '0.62rem' }}></i>
            </button>

            {locOpen ? (
              <form className="fm-loc-popover" onSubmit={saveLocation}>
                <div className="small fw-semibold mb-2">Delivery Area or PIN Code</div>
                <div className="d-flex gap-2">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Enter area or PIN code"
                    value={locInput}
                    onChange={e => setLocInput(e.target.value)}
                    autoFocus
                  />
                  <button type="submit" className="btn btn-fm btn-sm">Set</button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={() => setMobileSearchOpen(s => !s)}
          aria-label="Toggle search"
        >
          <i className="fa-solid fa-magnifying-glass"></i>
        </button>
        <button
          type="button"
          className="fm-mheader-btn"
          onClick={handleShare}
          aria-label="Share shop page"
          title="Share"
        >
          <i className="fa-solid fa-share-nodes"></i>
        </button>
      </header>

      {/* MOBILE EXPANDABLE SEARCH BAR */}
      {mobileSearchOpen ? (
        <div className="fm-shop-msearch">
          <div className="fm-search-input-wrap">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input
              type="search"
              placeholder="Search chicken, mutton, prawns, eggs..."
              value={search}
              onChange={e => onSearchChange(e.target.value)}
            />
            {search ? (
              <button type="button" className="fm-search-clear" onClick={() => onSearchChange('')} aria-label="Clear search">
                <i className="fa-solid fa-xmark"></i>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* SPLIT-PANE WORKSPACE */}
      <div className="fm-shop-workspace">
        {/* LEFT STICKY CATEGORY SIDEBAR */}
        <aside className="fm-cat-sidebar" ref={sidebarRef} aria-label="Product categories">
          <button
            type="button"
            className={'fm-cat-item' + (!category ? ' active' : '')}
            onClick={() => onCategoryChange('')}
          >
            <span className="fm-cat-thumb all">
              <i className="fa-solid fa-border-all"></i>
            </span>
            <span className="fm-cat-name">All Cuts</span>
          </button>

          {catsError ? (
            <div className="p-2 text-muted small text-center">Failed</div>
          ) : (
            categories.map(c => {
              const isSelected = String(category) === String(c.id);
              const catImg = resolveEntityImage(c.imageUrl, c.name, c.name);
              const catFallback = fallbackImageFor(c.name, c.name);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={'fm-cat-item' + (isSelected ? ' active' : '')}
                  onClick={() => onCategoryChange(String(c.id))}
                >
                  <span className="fm-cat-thumb">
                    <img
                      src={catImg}
                      alt={c.name}
                      loading="lazy"
                      onError={e => {
                        if (e.currentTarget.src !== catFallback) e.currentTarget.src = catFallback;
                      }}
                    />
                  </span>
                  <span className="fm-cat-name">{c.name}</span>
                </button>
              );
            })
          )}
        </aside>

        {/* RIGHT PRODUCT PANE (ONLY GRID SCROLLS) */}
        <main className="fm-prod-pane">
          {/* FIXED FILTER BAR */}
          <div className="fm-filter-bar" ref={filterWrapRef}>
            <div className="fm-filter-chips">
              <button
                type="button"
                className={'fm-chip-btn' + (openMenu === 'filters' || activeFilterCount > 0 ? ' active' : '')}
                onClick={() => setOpenMenu(m => (m === 'filters' ? null : 'filters'))}
              >
                <i className="fa-solid fa-sliders me-1"></i>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </button>

              <button
                type="button"
                className={'fm-chip-btn' + (openMenu === 'sort' || sort !== 'newest' ? ' active' : '')}
                onClick={() => setOpenMenu(m => (m === 'sort' ? null : 'sort'))}
              >
                {sortLabels[sort] || 'Sort'} <i className="fa-solid fa-chevron-down ms-1"></i>
              </button>

              <button
                type="button"
                className={'fm-chip-btn' + (openMenu === 'price' || priceRange !== 'all' ? ' active' : '')}
                onClick={() => setOpenMenu(m => (m === 'price' ? null : 'price'))}
              >
                {priceLabels[priceRange] || 'Price'} <i className="fa-solid fa-chevron-down ms-1"></i>
              </button>

              <button
                type="button"
                className={'fm-chip-btn' + (openMenu === 'weight' || weightFilter !== 'all' ? ' active' : '')}
                onClick={() => setOpenMenu(m => (m === 'weight' ? null : 'weight'))}
              >
                {weightLabels[weightFilter] || 'Weight'} <i className="fa-solid fa-chevron-down ms-1"></i>
              </button>

              <button
                type="button"
                className={'fm-chip-btn' + (typeFilter === 'fresh' ? ' active' : '')}
                onClick={() => setTypeFilter(t => (t === 'fresh' ? 'all' : 'fresh'))}
              >
                Fresh
              </button>

              <button
                type="button"
                className={'fm-chip-btn' + (typeFilter === 'frozen' ? ' active' : '')}
                onClick={() => setTypeFilter(t => (t === 'frozen' ? 'all' : 'frozen'))}
              >
                Frozen
              </button>

              <button
                type="button"
                className={'fm-chip-btn' + (offersOnly ? ' active' : '')}
                onClick={() => setOffersOnly(o => !o)}
              >
                <i className="fa-solid fa-tag me-1"></i>Offers
              </button>
            </div>

            {/* DESKTOP DROPDOWN / MOBILE BOTTOM SHEET */}
            {openMenu ? (
              <>
                <div className="fm-sheet-backdrop" onClick={() => setOpenMenu(null)}></div>
                <div className="fm-filter-panel" role="dialog" aria-label="Filter options">
                  <div className="fm-sheet-handle"></div>
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <strong className="small text-uppercase" style={{ letterSpacing: '0.04em' }}>
                      {openMenu === 'sort' ? 'Sort By' : openMenu === 'price' ? 'Price Range' : openMenu === 'weight' ? 'Weight / Pack' : 'All Filters'}
                    </strong>
                    <button type="button" className="btn btn-link btn-sm p-0 text-muted" onClick={() => setOpenMenu(null)}>
                      Close
                    </button>
                  </div>

                  {openMenu === 'sort' ? (
                    <div className="fm-panel-list">
                      {[
                        ['newest', 'Newest First'],
                        ['price_asc', 'Price: Low to High'],
                        ['price_desc', 'Price: High to Low'],
                        ['rating', 'Top Rated'],
                        ['popularity', 'Most Popular']
                      ].map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className={'fm-panel-opt' + (sort === val ? ' active' : '')}
                          onClick={() => onSortChange(val)}
                        >
                          <span>{label}</span>
                          {sort === val ? <i className="fa-solid fa-check"></i> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {openMenu === 'price' ? (
                    <div className="fm-panel-list">
                      {[
                        ['all', 'All Prices'],
                        ['under300', 'Under ₹300'],
                        ['300to600', '₹300 – ₹600'],
                        ['above600', 'Above ₹600']
                      ].map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className={'fm-panel-opt' + (priceRange === val ? ' active' : '')}
                          onClick={() => onPriceChange(val)}
                        >
                          <span>{label}</span>
                          {priceRange === val ? <i className="fa-solid fa-check"></i> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {openMenu === 'weight' ? (
                    <div className="fm-panel-list">
                      {[
                        ['all', 'All Weights'],
                        ['1kg', '1 KG & above'],
                        ['small', 'Packs / Smaller']
                      ].map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className={'fm-panel-opt' + (weightFilter === val ? ' active' : '')}
                          onClick={() => { setWeightFilter(val); setOpenMenu(null); }}
                        >
                          <span>{label}</span>
                          {weightFilter === val ? <i className="fa-solid fa-check"></i> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {openMenu === 'filters' ? (
                    <div className="d-flex flex-column gap-3">
                      <label className="form-check mb-0 small d-flex align-items-center gap-2">
                        <input
                          type="checkbox"
                          className="form-check-input mt-0"
                          checked={inStockOnly}
                          onChange={e => onToggleStock(e.target.checked)}
                        />
                        <span>In Stock Only</span>
                      </label>

                      <label className="form-check mb-0 small d-flex align-items-center gap-2">
                        <input
                          type="checkbox"
                          className="form-check-input mt-0"
                          checked={offersOnly}
                          onChange={e => setOffersOnly(e.target.checked)}
                        />
                        <span>Offers &amp; Discounts Only</span>
                      </label>

                      <div>
                        <div className="small text-muted mb-1">Minimum Rating</div>
                        <div className="d-flex gap-2">
                          {['', '4', '3'].map(r => (
                            <button
                              key={r || 'any'}
                              type="button"
                              className={'fm-mini-pill' + (minRating === r ? ' active' : '')}
                              onClick={() => onRatingChange(r)}
                            >
                              {r ? `${r}★+` : 'Any'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="d-flex justify-content-between pt-2 border-top">
                        <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={clearAllFilters}>
                          Reset All
                        </button>
                        <button type="button" className="btn btn-sm btn-fm" onClick={() => setOpenMenu(null)}>
                          Apply
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>

          {/* FIXED HEADER SUMMARY */}
          <div className="fm-prod-header-row">
            <h1 className="fm-prod-heading">{activeCategoryTitle}</h1>
            <span className="fm-prod-count">
              {visibleProducts ? visibleProducts.length : totalElements} items
            </span>
          </div>

          {/* ONLY THIS PRODUCT GRID REGION SCROLLS VERTICALLY */}
          <div className="fm-prod-scroll" ref={prodScrollRef}>
            {visibleProducts === null ? (
              <div className="fm-prod-grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div className="fm-skeleton-card" key={i} aria-hidden="true">
                    <div className="fm-skeleton-img"></div>
                    <div className="fm-skeleton-body">
                      <div className="fm-skeleton-line sm"></div>
                      <div className="fm-skeleton-line"></div>
                      <div className="fm-skeleton-line md"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <EmptyState icon="fa-triangle-exclamation" title={error} />
            ) : visibleProducts.length === 0 ? (
              <EmptyState
                icon="fa-magnifying-glass"
                title="No products found"
                text="Try another category or clear your filters."
              />
            ) : (
              <div className="fm-prod-grid">
                {visibleProducts.map(p => (
                  <ProductCard key={p.id} product={p} onQuickView={openQuickView} />
                ))}
              </div>
            )}

            {totalPages > 1 ? (
              <div className="pagination-fm pb-4">
                <button className="page-btn prev" disabled={page === 0} onClick={() => goPage(page - 1)} aria-label="Previous page">&#8249;</button>
                {pagerItems(page, totalPages).map((item, i) => item === '...' ? (
                  <span className="page-dots" key={'d' + i}>&#8230;</span>
                ) : (
                  <button key={item} className={'page-btn' + (item === page ? ' active' : '')} onClick={() => goPage(item)}>{item + 1}</button>
                ))}
                <button className="page-btn next" disabled={page >= totalPages - 1} onClick={() => goPage(page + 1)} aria-label="Next page">&#8250;</button>
              </div>
            ) : null}
          </div>
        </main>
      </div>

      {/* FLOATING CART SUMMARY BAR */}
      {showCartBar ? (
        <div className="fm-shop-cartbar">
          <div className="fm-shop-cartbar-inner">
            <div className="fm-shop-cartbar-left">
              <span className="fm-shop-cartbar-qty">
                {count} {count === 1 ? 'item' : 'items'}
              </span>
              <span className="fm-shop-cartbar-total">{fmtMoney(cartTotal)}</span>
            </div>
            <Link to="/cart" className="fm-shop-cartbar-cta">
              View Cart <i className="fa-solid fa-chevron-right ms-1"></i>
            </Link>
          </div>
        </div>
      ) : null}

      {/* FIXED BOTTOM NAVIGATION */}
      <CustomerBottomNav
        onCategoriesClick={() => {
          if (sidebarRef.current) sidebarRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}

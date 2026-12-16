import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDeliveryLocation } from '../context/LocationContext';
import { apiCall } from '../lib/api';
import { resolveEntityImage } from '../lib/categoryVisuals';
import { fmtMoney, effectivePrice } from '../lib/format';
import { showToast } from '../lib/toast';

export default function Header() {
  const { locationLabel, setConfirmedLocation } = useDeliveryLocation();
  const navigate = useNavigate();

  const [locOpen, setLocOpen] = useState(false);
  const [locInput, setLocInput] = useState('');

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const searchWrapRef = useRef(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    function onDocClick(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSuggestOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function onQueryChange(val) {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSuggestOpen(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await apiCall('/api/products?search=' + encodeURIComponent(trimmed) + '&size=5');
        const items = (res.data && res.data.content) || [];
        setSuggestions(items);
        setSuggestOpen(true);
      } catch {
        setSuggestions([]);
      }
    }, 220);
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    setSuggestOpen(false);
    const trimmed = query.trim();
    navigate(trimmed ? '/shop?search=' + encodeURIComponent(trimmed) : '/shop');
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

  return (
    <header className="fm-pheader">
      <div className="fm-pheader-inner">
        <div className="fm-pheader-left">
          <Link className="fm-pheader-brand" to="/">
            <span className="fm-pheader-logo-mark"><i className="fa-solid fa-drumstick-bite"></i></span>
            <span className="fm-pheader-logo-text">Fresh<span>Meat</span></span>
          </Link>

          <div className="fm-loc-wrap">
            <button
              type="button"
              className="fm-loc-btn"
              onClick={() => setLocOpen(o => !o)}
              title="Change delivery location"
            >
              <i className="fa-solid fa-location-dot"></i>
              <span className="fm-loc-texts">
                <small>Delivering to</small>
                <strong>{locationLabel} <i className="fa-solid fa-chevron-down ms-1" style={{ fontSize: '0.65rem' }}></i></strong>
              </span>
            </button>

            {locOpen ? (
              <form className="fm-loc-popover" onSubmit={saveLocation}>
                <div className="small fw-semibold mb-2">Delivery Area or Pincode</div>
                <div className="d-flex gap-2">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Indiranagar, Bengaluru"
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

        <div className="fm-pheader-search" ref={searchWrapRef}>
          <form onSubmit={handleSearchSubmit} className="fm-pheader-search-form">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input
              type="search"
              placeholder='Search "chicken curry cut", "prawns", "mutton"...'
              value={query}
              onChange={e => onQueryChange(e.target.value)}
              onFocus={() => { if (suggestions.length > 0) setSuggestOpen(true); }}
            />
            {query ? (
              <button
                type="button"
                className="fm-search-clear"
                onClick={() => { setQuery(''); setSuggestions([]); setSuggestOpen(false); }}
                aria-label="Clear search"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            ) : null}
          </form>

          {suggestOpen && suggestions.length > 0 ? (
            <div className="fm-search-suggestions">
              {suggestions.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="fm-suggest-row"
                  onClick={() => {
                    setSuggestOpen(false);
                    navigate('/product-details?id=' + item.id);
                  }}
                >
                  <img
                    src={resolveEntityImage(item.imageUrl, item.categoryName, item.name)}
                    alt=""
                    onError={e => { e.currentTarget.src = resolveEntityImage('', item.categoryName, item.name); }}
                  />
                  <span className="fm-suggest-info">
                    <strong>{item.name}</strong>
                    <small>{item.categoryName || 'Fresh Cut'}</small>
                  </span>
                  <span className="fm-suggest-price">{fmtMoney(effectivePrice(item))}</span>
                </button>
              ))}
              <button
                type="button"
                className="fm-suggest-all"
                onClick={handleSearchSubmit}
              >
                See all results for &ldquo;{query.trim()}&rdquo;
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

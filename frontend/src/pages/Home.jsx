import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiCall, resolveImage } from '../lib/api';
import { fallbackImageFor, resolveEntityImage } from '../lib/categoryVisuals';
import { useAuth } from '../context/AuthContext';
import CustomerBottomNav from '../components/CustomerBottomNav';

const HERO_SLIDES = [
  {
    title: 'Farm-Fresh Chicken Cuts',
    sub: 'Cleaned, trimmed, and chilled at 0–4°C for everyday curries and grills.',
    cta: 'Shop Now',
    to: '/shop',
    img: '/images/chicken-curry-cut.jpg',
    fallbackKey: 'chicken',
    accent: '#A3080C'
  },
  {
    title: 'Tender Mutton & Goat Cuts',
    sub: 'Hygienically processed curry & biryani pieces delivered fresh to your door.',
    cta: 'Shop Now',
    to: '/shop',
    img: '/images/Chicken_Curry_Cut.png',
    fallbackKey: 'mutton',
    accent: '#780609'
  },
  {
    title: 'Fresh Fish & Prawns',
    sub: 'Descaled, cleaned, and packed hygienically for quick cooking.',
    cta: 'Shop Now',
    to: '/shop',
    img: '',
    fallbackKey: 'seafood',
    accent: '#8B1E24'
  }
];

export default function Home() {
  const { user, isLoggedIn } = useAuth();

  const [slideIdx, setSlideIdx] = useState(0);
  const touchStartX = useRef(null);
  const [categories, setCategories] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx(prev => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    apiCall('/api/categories')
      .then(res => setCategories((res.data || []).slice(0, 8)))
      .catch(() => setCategories([]));
  }, []);

  function onHeroTouchStart(e) {
    touchStartX.current = e.touches && e.touches[0] ? e.touches[0].clientX : null;
  }

  function onHeroTouchEnd(e) {
    if (touchStartX.current == null) return;
    const endX = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : null;
    if (endX == null) return;
    const diff = touchStartX.current - endX;
    if (Math.abs(diff) > 40) {
      setSlideIdx(prev => (diff > 0 ? (prev + 1) % HERO_SLIDES.length : (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length));
    }
    touchStartX.current = null;
  }

  const activeSlide = HERO_SLIDES[slideIdx];
  const slideImg = activeSlide.img
    ? resolveImage(activeSlide.img)
    : fallbackImageFor(activeSlide.fallbackKey, activeSlide.title);

  return (
    <div className="fm-home-root fm-home-single">
      {/* 3. WELCOME MESSAGE & TRACK ORDERS */}
      <div className="fm-home-welcome">
        <div className="fm-home-container d-flex align-items-center justify-content-between gap-2">
          <span className="fm-welcome-text">
            {isLoggedIn ? (
              <>
                Welcome back{user && user.name ? `, ${String(user.name).split(' ')[0]}` : ''}
                {user && !user.name && user.phone ? ` (+91 ${user.phone})` : ''}
              </>
            ) : (
              'Fresh cuts, delivered to your doorstep'
            )}
          </span>
          <Link to={isLoggedIn ? '/orders' : '/auth'} className="fm-welcome-link">
            {isLoggedIn ? (
              <>Track Orders <i className="fa-solid fa-arrow-right ms-1"></i></>
            ) : (
              <>Sign In <i className="fa-solid fa-arrow-right ms-1"></i></>
            )}
          </Link>
        </div>
      </div>

      <div className="fm-home-main">
        {/* 4. PROMOTIONAL BANNER CAROUSEL */}
        <section className="fm-hero-wrap">
          <div className="fm-home-container">
            <div
              className="fm-hero-carousel"
              style={{ '--slide-accent': activeSlide.accent }}
              onTouchStart={onHeroTouchStart}
              onTouchEnd={onHeroTouchEnd}
            >
              <div className="fm-hero-content">
                <h1 className="fm-hero-heading">{activeSlide.title}</h1>
                <p className="fm-hero-copy">{activeSlide.sub}</p>
                <Link to={activeSlide.to} className="fm-hero-cta">
                  {activeSlide.cta} <i className="fa-solid fa-arrow-right ms-1"></i>
                </Link>
              </div>

              <div className="fm-hero-media">
                <img
                  src={slideImg}
                  alt={activeSlide.title}
                  onError={e => {
                    e.currentTarget.src = fallbackImageFor(activeSlide.fallbackKey, activeSlide.title);
                  }}
                />
              </div>

              <button
                type="button"
                className="fm-hero-arrow prev"
                aria-label="Previous slide"
                onClick={() => setSlideIdx(prev => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
              >
                <i className="fa-solid fa-chevron-left"></i>
              </button>
              <button
                type="button"
                className="fm-hero-arrow next"
                aria-label="Next slide"
                onClick={() => setSlideIdx(prev => (prev + 1) % HERO_SLIDES.length)}
              >
                <i className="fa-solid fa-chevron-right"></i>
              </button>

              <div className="fm-hero-dots" role="tablist" aria-label="Hero slides">
                {HERO_SLIDES.map((s, idx) => (
                  <button
                    key={s.title}
                    type="button"
                    role="tab"
                    aria-selected={idx === slideIdx}
                    aria-label={`Slide ${idx + 1}`}
                    className={'fm-hero-dot' + (idx === slideIdx ? ' active' : '')}
                    onClick={() => setSlideIdx(idx)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. SHOP BY CATEGORY */}
        <section className="fm-home-sec fm-home-cat-sec">
          <div className="fm-home-container">
            <div className="fm-sec-head">
              <div>
                <h2 className="fm-sec-title">Shop by Category</h2>
              </div>
              <Link to="/shop" className="fm-view-all">
                View All <i className="fa-solid fa-chevron-right ms-1"></i>
              </Link>
            </div>

            {categories === null ? (
              <div className="fm-home-cat-grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div className="fm-cat-skel" key={i} aria-hidden="true">
                    <div className="fm-cat-skel-img"></div>
                    <div className="fm-skeleton-line sm"></div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="fm-home-cat-grid">
                {categories.map(c => {
                  const catImg = resolveEntityImage(c.imageUrl, c.name, c.name);
                  const catFallback = fallbackImageFor(c.name, c.name);
                  return (
                    <Link
                      key={c.id}
                      to={'/shop?category=' + encodeURIComponent(c.id)}
                      className="fm-home-cat-card"
                    >
                      <div className="fm-home-cat-img">
                        <img
                          src={catImg}
                          alt={c.name}
                          loading="lazy"
                          onError={e => {
                            if (e.currentTarget.src !== catFallback) e.currentTarget.src = catFallback;
                          }}
                        />
                      </div>
                      <span className="fm-home-cat-name">{c.name}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 6. BOTTOM NAVIGATION */}
      <CustomerBottomNav />
    </div>
  );
}

import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function CustomerBottomNav({ onCategoriesClick }) {
  const location = useLocation();
  const { isLoggedIn } = useAuth();
  const path = location.pathname.toLowerCase();

  const isHome = path === '/';
  const isCategories = path.startsWith('/shop');
  const isAccount = path.startsWith('/account') || path.startsWith('/profile') || path.startsWith('/orders');

  return (
    <nav className="fm-mobile-bnav fm-customer-bnav" aria-label="Customer navigation">
      <Link to="/" className={'fm-bnav-item' + (isHome ? ' active' : '')}>
        <i className="fa-solid fa-house"></i>
        <span>Home</span>
      </Link>
      {isCategories && onCategoriesClick ? (
        <button type="button" className="fm-bnav-item active" onClick={onCategoriesClick}>
          <i className="fa-solid fa-layer-group"></i>
          <span>Categories</span>
        </button>
      ) : (
        <Link to="/shop" className={'fm-bnav-item' + (isCategories ? ' active' : '')}>
          <i className="fa-solid fa-layer-group"></i>
          <span>Categories</span>
        </Link>
      )}
      <Link
        to={isLoggedIn ? '/account' : '/auth?redirect=%2Faccount'}
        className={'fm-bnav-item' + (isAccount ? ' active' : '')}
      >
        <i className="fa-solid fa-user"></i>
        <span>Account</span>
      </Link>
    </nav>
  );
}

import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import QuickViewModal from './QuickViewModal';

/* Customer-facing shell: shared header, page content and shared footer, plus
   the global Quick View modal. Scrolls to the top on navigation. */
export default function CustomerLayout() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const isShop = location.pathname.startsWith('/shop');
  const isHome = location.pathname === '/';
  const isAccount = location.pathname.startsWith('/account');
  const isOrderFlow = location.pathname.startsWith('/orders')
    || location.pathname.startsWith('/order-details')
    || location.pathname.startsWith('/order-tracking');
  const isCart = location.pathname.startsWith('/cart')
    || location.pathname.startsWith('/add-address')
    || location.pathname.startsWith('/payment');

  const routeClass = isShop ? 'fm-route-shop' : isHome ? 'fm-route-home' : isCart ? 'fm-route-cart' : '';

  return (
    <div className={routeClass}>
      {(!isAccount && !isOrderFlow) ? <div id="shared-header"><Header /></div> : null}
      <Outlet />
      {!isOrderFlow ? <div id="shared-footer"><Footer /></div> : null}
      <QuickViewModal />
    </div>
  );
}

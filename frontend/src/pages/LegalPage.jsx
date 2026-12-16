import { Link } from 'react-router-dom';

export default function LegalPage({ type = 'terms' }) {
  const isPrivacy = type === 'privacy';
  return (
    <section className="section-pad pt-4">
      <div className="container" style={{ maxWidth: 760 }}>
        <div className="card card-fm p-4 p-md-5">
          <div className="mb-3">
            <Link to="/" className="small text-muted">
              <i className="fa-solid fa-arrow-left me-1"></i>Back to Home
            </Link>
          </div>
          <h1 className="mb-3">{isPrivacy ? 'Privacy Policy' : 'Terms and Conditions'}</h1>
          {isPrivacy ? (
            <>
              <p className="text-muted">
                FreshMeat collects only the information needed to authenticate your mobile number,
                process orders, and deliver fresh cuts to your address.
              </p>
              <h5>Information We Store</h5>
              <p className="text-muted">
                Your verified mobile number, optional full name, optional email address, saved delivery
                addresses, and order history are stored securely to fulfill your deliveries.
              </p>
              <h5>Authentication &amp; Security</h5>
              <p className="text-muted mb-0">
                Customer accounts use one-time mobile verification codes (OTP) and secure session tokens.
              </p>
            </>
          ) : (
            <>
              <p className="text-muted">
                By using FreshMeat, you agree to provide accurate delivery details and a valid Indian
                mobile number for order updates and OTP verification.
              </p>
              <h5>Orders &amp; Delivery</h5>
              <p className="text-muted">
                Product availability, pricing, and delivery slots are confirmed at checkout. Please
                ensure someone is available at the delivery address during your selected slot.
              </p>
              <h5>Account Usage</h5>
              <p className="text-muted mb-0">
                Your FreshMeat account is personal to your verified mobile number.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

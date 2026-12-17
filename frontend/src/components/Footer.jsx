import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Phone, Mail, Clock, CheckCircle2 } from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import { isAdminSession, isSellerOnlyUser } from '../utils/auth.js';
import '../static/Footer.css';

export default function Footer() {
  const { showToast } = useToast();
  const [subscribedEmail, setSubscribedEmail] = useState('');
  const isAdminOnly = isAdminSession();
  const isSellerOnly = isSellerOnlyUser();

  const handleSubscribe = (e) => {
    e.preventDefault();
    const email = e.target.email.value.trim();
    if (!email) return;
    setSubscribedEmail(email);
    showToast(`Subscribed ${email} to the LoyalKart edit.`, 'success');
    e.target.reset();
  };

  if (isAdminOnly) {
    return (
      <footer className="footer">
        <div className="footer-bottom">
          <div className="footer-bottom-inner">
            <p>&copy; {new Date().getFullYear()} LoyalKart Admin Workspace &middot; Store Operations</p>
            <div className="payment-methods">
              <Link to="/admin" className="payment-badge">Admin Workspace</Link>
            </div>
          </div>
        </div>
      </footer>
    );
  }

  if (isSellerOnly) {
    return (
      <footer className="footer">
        <div className="footer-bottom">
          <div className="footer-bottom-inner">
            <p>&copy; {new Date().getFullYear()} LoyalKart Seller Center &middot; Inventory &amp; Dispatch Portal</p>
            <div className="payment-methods">
              <Link to="/seller" className="payment-badge">My Products</Link>
              <Link to="/seller?tab=upload" className="payment-badge">Upload Product</Link>
              <Link to="/seller?tab=orders" className="payment-badge">Customer Orders</Link>
              <Link to="/profile" className="payment-badge">Account</Link>
            </div>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="footer">
      <div className="footer-top">
        <div className="footer-brand">
          <Link to="/" className="footer-logo">
            <span className="footer-logo-mark" aria-hidden="true">LK</span>
            <span>LoyalKart</span>
          </Link>
          <p>
            A considered marketplace for everyday essentials, wardrobe staples, and objects built to last.
          </p>
        </div>

        <div className="footer-newsletter">
          <h3>Join the LoyalKart Edit</h3>
          <p>Receive early access to new arrivals, seasonal edits, and member offers.</p>
          <form onSubmit={handleSubscribe} className="newsletter-form">
            <label htmlFor="footer-newsletter-email" className="sr-only">Email address</label>
            <input
              id="footer-newsletter-email"
              type="email"
              name="email"
              required
              placeholder="you@example.com"
              className="field-input"
            />
            <button type="submit" className="btn btn-primary">Subscribe</button>
          </form>
          {subscribedEmail && (
            <p className="newsletter-confirmed">
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Thanks! Updates will be sent to {subscribedEmail}.</span>
            </p>
          )}
        </div>
      </div>

      <div className="footer-divider" />

      <div className="footer-links-grid">
        <div className="footer-column">
          <h4>Shop</h4>
          <ul>
            <li><Link to="/">All Products</Link></li>
            <li><Link to="/saved-items">Saved Items</Link></li>
            <li><Link to="/cart">Shopping Bag</Link></li>
            <li><Link to="/checkout">Checkout</Link></li>
          </ul>
        </div>

        <div className="footer-column">
          <h4>Customer Care</h4>
          <ul>
            <li><Link to="/orders">Track Orders</Link></li>
            <li><Link to="/seller">Seller Hub</Link></li>
            <li><Link to="/shipping-info">Shipping &amp; Delivery</Link></li>
            <li><Link to="/profile">My Account</Link></li>
            <li><Link to="/about">Our Story &amp; Quality</Link></li>
            <li><Link to="/admin/login">Store Portal</Link></li>
          </ul>
        </div>

        <div className="footer-column contact-column">
          <h4>Contact &amp; Hours</h4>
          <ul className="footer-contact-list">
            <li>
              <MapPin size={15} aria-hidden="true" />
              <span>123 Commerce St, Tech City</span>
            </li>
            <li>
              <Phone size={15} aria-hidden="true" />
              <span>+1 (800) 123-4567</span>
            </li>
            <li>
              <Mail size={15} aria-hidden="true" />
              <a href="mailto:support@loyalkart.com">support@loyalkart.com</a>
            </li>
            <li>
              <Clock size={15} aria-hidden="true" />
              <span>Mon – Fri, 9am – 6pm</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="footer-bottom-inner">
          <p>&copy; {new Date().getFullYear()} LoyalKart. All rights reserved.</p>

          <div className="payment-methods" aria-label="Accepted payment methods">
            <span>Accepted payments:</span>
            {['VISA', 'Mastercard', 'PayPal', 'COD'].map((method) => (
              <span key={method} className="payment-badge">
                {method}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

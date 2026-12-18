import { useCart } from "../context/CardContext.jsx";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, ShoppingBag, Trash2, Truck } from "lucide-react";
import { isAuthenticated } from "../utils/auth.js";
import ProductImage from "../components/ProductImage.jsx";
import { usePageTitle } from "../utils/usePageTitle.js";
import "../static/CartPage.css";

const FREE_SHIPPING_THRESHOLD = 50;

function CartPage() {
    const { cartItems, total, removeFromCart, updateQuantity } = useCart();
    const navigate = useNavigate();
    const loggedIn = isAuthenticated();

    usePageTitle("Shopping Bag");

    const totalQuantity = cartItems.reduce((acc, item) => acc + item.quantity, 0);
    const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - total);
    const shippingProgress = Math.min(100, (total / FREE_SHIPPING_THRESHOLD) * 100);

    return (
        <div className="cart-page-wrapper">
            <div className="page-breadcrumb-bar">
                <button type="button" onClick={() => navigate("/")} className="back-btn">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Continue Shopping</span>
                </button>
            </div>

            <div className="cart-header-title">
                <h1>Shopping Bag</h1>
                <span className="cart-header-count">
                    ({totalQuantity} {totalQuantity === 1 ? "item" : "items"})
                </span>
            </div>

            {cartItems.length === 0 ? (
                <div className="empty-state-panel">
                    <div className="empty-state-icon">
                        <ShoppingBag size={26} />
                    </div>
                    <h2>Your bag is empty</h2>
                    <p>Explore the LoyalKart collection and add pieces you love to your bag.</p>
                    <Link to="/" className="btn btn-primary">
                        Browse Products
                    </Link>
                </div>
            ) : (
                <div className="cart-grid">
                    <div className="cart-items-section">
                        <div className="shipping-progress-banner">
                            <div className="shipping-progress-text">
                                <Truck size={16} aria-hidden="true" />
                                {remainingForFreeShipping === 0 ? (
                                    <span>Complimentary standard shipping &amp; 30-day returns included.</span>
                                ) : (
                                    <span>
                                        Complimentary standard shipping applies on this order (₹{remainingForFreeShipping.toFixed(2)} toward the ₹50+ gift tier).
                                    </span>
                                )}
                            </div>
                            <div className="shipping-progress-track" aria-hidden="true">
                                <div
                                    className="shipping-progress-fill"
                                    style={{ width: `${shippingProgress}%` }}
                                />
                            </div>
                        </div>

                        {cartItems.map((item) => (
                            <div key={item.id} className="cart-item-row">
                                <Link to={`/products/${item.product}`} className="cart-item-thumb">
                                    <ProductImage
                                        src={item.product_image}
                                        alt={item.product_name}
                                    />
                                </Link>

                                <div className="cart-item-info-col">
                                    <Link to={`/products/${item.product}`} className="cart-item-name-link">
                                        {item.product_name}
                                    </Link>
                                    <span className="cart-item-unit-price">
                                        ₹{parseFloat(item.product_price).toFixed(2)} each
                                    </span>
                                </div>

                                <div className="cart-item-controls-col">
                                    <div className="cart-item-quantity-box">
                                        <button
                                            type="button"
                                            className="qty-change-btn"
                                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                            aria-label={`Decrease quantity of ${item.product_name}`}
                                        >
                                            −
                                        </button>
                                        <span className="qty-count-val">{item.quantity}</span>
                                        <button
                                            type="button"
                                            className="qty-change-btn"
                                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                            aria-label={`Increase quantity of ${item.product_name}`}
                                        >
                                            +
                                        </button>
                                    </div>
                                </div>

                                <div className="cart-item-subtotal-col">
                                    <span className="cart-item-price-label">Subtotal</span>
                                    <span className="cart-item-price-value">
                                        ₹{(parseFloat(item.product_price) * item.quantity).toFixed(2)}
                                    </span>
                                </div>

                                <div className="cart-item-remove-col">
                                    <button
                                        type="button"
                                        className="cart-row-remove-btn"
                                        onClick={() => removeFromCart(item.id)}
                                        aria-label={`Remove ${item.product_name} from bag`}
                                        title="Remove from bag"
                                    >
                                        <Trash2 size={16} aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    <aside className="cart-summary-section" aria-label="Order summary">
                        <div className="cart-summary-sticky-card">
                            <h2>Order Summary</h2>

                            <div className="cart-summary-details">
                                <div className="summary-row">
                                    <span>Subtotal</span>
                                    <span>₹{total.toFixed(2)}</span>
                                </div>
                                <div className="summary-row">
                                    <span>Standard Shipping</span>
                                    <span className="free-shipping-tag">FREE</span>
                                </div>
                                <div className="summary-row">
                                    <span>Estimated Tax</span>
                                    <span>₹0.00</span>
                                </div>
                            </div>

                            <hr className="summary-card-divider" />

                            <div className="summary-total-row">
                                <span>Total</span>
                                <span>₹{total.toFixed(2)}</span>
                            </div>

                            <Link
                                to={loggedIn ? "/checkout" : "/login"}
                                className="btn btn-primary btn-lg btn-full cart-checkout-cta-btn"
                            >
                                {loggedIn ? "Proceed to Checkout" : "Sign in to Checkout"}
                            </Link>

                            <div className="cart-trust-badge">
                                <Lock size={13} aria-hidden="true" />
                                <span>Encrypted checkout &amp; 30-day returns</span>
                            </div>
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
}

export default CartPage;

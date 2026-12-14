import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
    ArrowLeft,
    Lock,
    ShoppingBag,
    Banknote,
    CreditCard,
    CheckCircle2,
    AlertCircle,
    Truck,
} from "lucide-react";
import { useCart } from "../context/CardContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useNotifications } from "../context/NotificationContext.jsx";
import { authFetch } from "../utils/auth.js";
import { apiUrl } from "../utils/api.js";
import { usePageTitle } from "../utils/usePageTitle.js";
import ProductImage from "../components/ProductImage.jsx";
import "../static/CheakoutPage.css";

function CheakoutPage() {
    const navigate = useNavigate();
    const { cartItems, total, clearCart } = useCart();
    const { showToast } = useToast();
    const { refreshNotifications } = useNotifications();

    usePageTitle("Secure Checkout");

    const [form, setForm] = useState({
        name: "",
        address: "",
        phone: "",
        payment_method: "COD"
    });

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState(null);
    const [confirmedOrder, setConfirmedOrder] = useState(null);

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setForm((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setMessage(null);
        try {
            const res = await authFetch(apiUrl("/api/orders/create/"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form)
            });

            const data = await res.json();
            if (res.ok) {
                setConfirmedOrder(data);
                clearCart();
                showToast(
                    `Order #${data.order_id} placed (${data.tracking_number || "Order Placed"}).`,
                    "success",
                    4500
                );
                await refreshNotifications({ announceNew: false });
            } else {
                const errText =
                    data.error ||
                    (typeof data === "object" ? Object.values(data).flat().join(" ") : null) ||
                    "Failed to place order. Please check your details and try again.";
                setMessage({ text: errText, type: "error" });
            }
        } catch (error) {
            console.error("Error placing order:", error);
            setMessage({ text: "A network error occurred. Please try again.", type: "error" });
        } finally {
            setLoading(false);
        }
    };

    if (confirmedOrder) {
        return (
            <div className="checkout-page-wrapper">
                <div className="checkout-steps-bar">
                    <div className="checkout-steps" aria-label="Checkout progress">
                        <span className="step-item completed">1. Bag</span>
                        <span className="step-sep" aria-hidden="true">/</span>
                        <span className="step-item completed">2. Shipping &amp; Payment</span>
                        <span className="step-sep" aria-hidden="true">/</span>
                        <span className="step-item active">3. Confirmation</span>
                    </div>
                </div>

                <div className="empty-state-panel checkout-confirmed-card">
                    <div className="empty-state-icon confirmed-icon">
                        <CheckCircle2 size={28} />
                    </div>
                    <p className="confirmed-kicker">ORDER CONFIRMED</p>
                    <h2>Thank you for your order!</h2>
                    <p>
                        {confirmedOrder.order_id ? (
                            <>
                                Order <strong>#{confirmedOrder.order_id}</strong> is now{" "}
                            </>
                        ) : (
                            <>Your order is now </>
                        )}
                        <strong>{confirmedOrder.status_label || "Order Placed"}</strong>. You will receive status updates in your notification bell as it moves toward delivery.
                    </p>

                    {confirmedOrder.tracking_number && (
                        <div className="confirmed-tracking-box">
                            <span>Tracking Number</span>
                            <strong>{confirmedOrder.tracking_number}</strong>
                        </div>
                    )}

                    <div className="confirmed-actions">
                        <Link
                            to={confirmedOrder.order_id ? `/orders/${confirmedOrder.order_id}` : "/orders"}
                            className="btn btn-primary btn-lg"
                        >
                            <Truck size={16} aria-hidden="true" />
                            <span>Track Your Order</span>
                        </Link>
                        <Link to="/" className="btn btn-secondary btn-lg">
                            Continue Shopping
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    if (cartItems.length === 0) {
        return (
            <div className="checkout-page-wrapper">
                <div className="empty-state-panel">
                    <div className="empty-state-icon">
                        <ShoppingBag size={26} />
                    </div>
                    <h2>No items to checkout</h2>
                    <p>Your shopping bag is empty. Add products to your bag before checking out.</p>
                    <Link to="/" className="btn btn-primary">
                        Back to Shop
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="checkout-page-wrapper">
            <div className="page-breadcrumb-bar">
                <button type="button" onClick={() => navigate("/cart")} className="back-btn">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back to Bag</span>
                </button>

                <div className="checkout-steps" aria-label="Checkout progress">
                    <span className="step-item completed">1. Bag</span>
                    <span className="step-sep" aria-hidden="true">/</span>
                    <span className="step-item active">2. Shipping &amp; Payment</span>
                    <span className="step-sep" aria-hidden="true">/</span>
                    <span className="step-item">3. Confirmation</span>
                </div>
            </div>

            <div className="checkout-header-title">
                <h1>Secure Checkout</h1>
                <div className="checkout-secure-badge">
                    <Lock size={13} aria-hidden="true" />
                    <span>SSL Encrypted</span>
                </div>
            </div>

            <div className="checkout-grid">
                <div className="checkout-form-section">
                    <div className="checkout-panel">
                        <h2>Shipping &amp; Payment Details</h2>
                        <form onSubmit={handleSubmit} className="checkout-main-form">
                            <div className="field-group">
                                <label htmlFor="name" className="field-label">Full Name</label>
                                <input
                                    type="text"
                                    id="name"
                                    name="name"
                                    autoComplete="name"
                                    value={form.name}
                                    onChange={handleInputChange}
                                    required
                                    className="field-input"
                                    placeholder="Jane Doe"
                                />
                            </div>

                            <div className="field-group">
                                <label htmlFor="address" className="field-label">Delivery Address</label>
                                <textarea
                                    id="address"
                                    name="address"
                                    autoComplete="street-address"
                                    value={form.address}
                                    onChange={handleInputChange}
                                    required
                                    rows={3}
                                    className="field-textarea"
                                    placeholder="Street address, apartment/suite, city, postal code"
                                />
                            </div>

                            <div className="field-group">
                                <label htmlFor="phone" className="field-label">Phone Number</label>
                                <input
                                    type="tel"
                                    id="phone"
                                    name="phone"
                                    autoComplete="tel"
                                    value={form.phone}
                                    onChange={handleInputChange}
                                    required
                                    className="field-input"
                                    placeholder="+1 (555) 234-5678"
                                />
                                <span className="field-hint">Used by the courier for delivery updates.</span>
                            </div>

                            <div className="field-group">
                                <span className="field-label">Payment Method</span>
                                <div className="payment-options-grid" role="radiogroup" aria-label="Payment option">
                                    <label className={`payment-option-card ${form.payment_method === "COD" ? "is-selected" : ""}`}>
                                        <input
                                            type="radio"
                                            name="payment_method"
                                            value="COD"
                                            checked={form.payment_method === "COD"}
                                            onChange={handleInputChange}
                                        />
                                        <Banknote size={18} aria-hidden="true" />
                                        <div>
                                            <strong>Cash on Delivery</strong>
                                            <span>Pay when your order arrives</span>
                                        </div>
                                    </label>

                                    <label className={`payment-option-card ${form.payment_method === "credit" ? "is-selected" : ""}`}>
                                        <input
                                            type="radio"
                                            name="payment_method"
                                            value="credit"
                                            checked={form.payment_method === "credit"}
                                            onChange={handleInputChange}
                                        />
                                        <CreditCard size={18} aria-hidden="true" />
                                        <div>
                                            <strong>Online Card Payment</strong>
                                            <span>Credit or debit card</span>
                                        </div>
                                    </label>
                                </div>
                            </div>

                            {message && (
                                <div className={`status-banner ${message.type}`} role="status">
                                    {message.type === "success" ? (
                                        <CheckCircle2 size={17} aria-hidden="true" />
                                    ) : (
                                        <AlertCircle size={17} aria-hidden="true" />
                                    )}
                                    <span>{message.text}</span>
                                </div>
                            )}

                            <div className="checkout-form-actions">
                                <button
                                    type="submit"
                                    className="btn btn-primary btn-lg btn-full"
                                    disabled={loading}
                                >
                                    {loading ? "Placing Order…" : `Confirm & Place Order · $${total.toFixed(2)}`}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>

                <aside className="checkout-summary-section" aria-label="Order summary">
                    <div className="checkout-summary-sticky-card">
                        <h2>Order Summary</h2>
                        <div className="checkout-summary-items-list">
                            {cartItems.map((item) => (
                                <div key={item.id} className="checkout-summary-item-row">
                                    <div className="checkout-item-thumb-wrap">
                                        <ProductImage
                                            src={item.product_image}
                                            alt={item.product_name}
                                        />
                                        <span className="checkout-item-quantity-badge">{item.quantity}</span>
                                    </div>

                                    <div className="checkout-item-detail-col">
                                        <span className="checkout-item-name">{item.product_name}</span>
                                        <span className="checkout-item-price-each">
                                            ${parseFloat(item.product_price).toFixed(2)} each
                                        </span>
                                    </div>

                                    <div className="checkout-item-price-subtotal">
                                        ${(parseFloat(item.product_price) * item.quantity).toFixed(2)}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <hr className="checkout-summary-divider" />

                        <div className="checkout-cost-details">
                            <div className="cost-row">
                                <span>Subtotal</span>
                                <span>${total.toFixed(2)}</span>
                            </div>
                            <div className="cost-row">
                                <span>Shipping</span>
                                <span className="free-shipping-txt">FREE</span>
                            </div>
                            <div className="cost-row">
                                <span>Estimated Tax</span>
                                <span>$0.00</span>
                            </div>
                        </div>

                        <hr className="checkout-summary-divider" />

                        <div className="checkout-final-total-row">
                            <span>Total Due</span>
                            <span>${total.toFixed(2)}</span>
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    );
}

export default CheakoutPage;

import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowLeft, Lock, ShoppingBag, Banknote, CreditCard, CheckCircle2, AlertCircle } from "lucide-react";
import { useCart } from "../context/CardContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { authFetch } from "../utils/auth.js";
import { apiUrl } from "../utils/api.js";
import { usePageTitle } from "../utils/usePageTitle.js";
import ProductImage from "../components/ProductImage.jsx";
import "../static/CheakoutPage.css";

function CheakoutPage() {
    const navigate = useNavigate();
    const { cartItems, total, clearCart } = useCart();
    const { showToast } = useToast();

    usePageTitle("Secure Checkout");

    const [form, setForm] = useState({
        name: "",
        address: "",
        phone: "",
        payment_method: "COD"
    });

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState(null);
    const [orderSuccess, setOrderSuccess] = useState(false);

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
                setOrderSuccess(true);
                setMessage({ text: "Order placed successfully! Redirecting to the shop…", type: "success" });
                showToast("Order placed successfully! Thank you for shopping with LoyalKart.", "success");
                setTimeout(() => {
                    clearCart();
                    navigate("/");
                }, 1500);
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

    if (cartItems.length === 0 && !orderSuccess) {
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
                    <span className={`step-item ${orderSuccess ? "completed" : "active"}`}>2. Shipping &amp; Payment</span>
                    <span className="step-sep" aria-hidden="true">/</span>
                    <span className={`step-item ${orderSuccess ? "active" : ""}`}>3. Confirmation</span>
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
                                    disabled={loading || orderSuccess}
                                >
                                    {loading ? "Placing Order…" : orderSuccess ? "Order Confirmed" : `Confirm & Place Order · $${total.toFixed(2)}`}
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

import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Package, Truck, Globe, MapPin, Check } from "lucide-react";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/ShippingInfo.css";

const ShippingInfo = () => {
    const navigate = useNavigate();

    usePageTitle(
        "Shipping & Delivery",
        "View LoyalKart processing times, domestic and international shipping rates, and order tracking details."
    );

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    return (
        <div className="info-page-wrap">
            <div className="info-top-nav">
                <button type="button" onClick={() => navigate("/")} className="back-btn">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back to Shopping</span>
                </button>
            </div>

            <article className="info-container">
                <header className="info-header">
                    <p className="info-eyebrow">DELIVERY GUIDE</p>
                    <h1>Shipping &amp; Delivery</h1>
                    <p>Everything you need to know about order processing, delivery speeds, and international coverage.</p>
                </header>

                <section className="info-section">
                    <h2>
                        <span className="info-icon-box" aria-hidden="true">
                            <Package size={18} />
                        </span>
                        Processing Time
                    </h2>
                    <p>
                        All orders are processed within <strong>1–2 business days</strong> (excluding weekends and public holidays) after receiving your order confirmation email. You will receive an additional notification once your shipment is dispatched.
                    </p>
                </section>

                <section className="info-section">
                    <h2>
                        <span className="info-icon-box" aria-hidden="true">
                            <Truck size={18} />
                        </span>
                        Shipping Rates &amp; Delivery Estimates
                    </h2>
                    <p>Shipping rates are calculated transparently before you confirm your order:</p>
                    <div className="shipping-tiers-grid">
                        <div className="shipping-tier-card">
                            <span className="tier-name">Standard Shipping</span>
                            <strong className="tier-price">Free over $50</strong>
                            <span className="tier-eta">5–7 business days</span>
                        </div>
                        <div className="shipping-tier-card">
                            <span className="tier-name">Expedited Shipping</span>
                            <strong className="tier-price">$12.99</strong>
                            <span className="tier-eta">2–3 business days</span>
                        </div>
                        <div className="shipping-tier-card">
                            <span className="tier-name">Next Day Delivery</span>
                            <strong className="tier-price">$24.99</strong>
                            <span className="tier-eta">1 business day</span>
                        </div>
                    </div>
                    <p className="info-note">
                        Note: Carrier transit times may occasionally vary due to severe weather or regional customs inspections.
                    </p>
                </section>

                <section className="info-section">
                    <h2>
                        <span className="info-icon-box" aria-hidden="true">
                            <Globe size={18} />
                        </span>
                        International Shipping
                    </h2>
                    <p>
                        We ship to over 50 countries worldwide. International shipping rates vary by destination and are displayed at checkout. Orders shipped outside your home region may be subject to local import duties and taxes (including VAT) upon arrival.
                    </p>
                </section>

                <section className="info-section">
                    <h2>
                        <span className="info-icon-box" aria-hidden="true">
                            <MapPin size={18} />
                        </span>
                        Tracking Your Order
                    </h2>
                    <ul className="info-checklist">
                        <li>
                            <Check size={15} aria-hidden="true" />
                            <span>Tracking numbers are sent via email as soon as your package leaves our warehouse.</span>
                        </li>
                        <li>
                            <Check size={15} aria-hidden="true" />
                            <span>Please allow up to 48 hours for carrier tracking scans to update.</span>
                        </li>
                        <li>
                            <Check size={15} aria-hidden="true" />
                            <span>
                                Need assistance? Email <a href="mailto:support@loyalkart.com">support@loyalkart.com</a> with your order reference.
                            </span>
                        </li>
                    </ul>
                </section>
            </article>
        </div>
    );
};

export default ShippingInfo;

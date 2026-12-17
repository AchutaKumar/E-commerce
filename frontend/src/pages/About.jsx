import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Gem, Rocket, ShieldCheck, MessageSquare } from "lucide-react";
import useSWR from "swr";
import { usePageTitle } from "../utils/usePageTitle";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import "../static/About.css";

const fetcher = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

const About = () => {
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { data: storeConfig } = useSWR(apiUrl("/api/store-config/"), fetcher);
    const [inquiryForm, setInquiryForm] = useState({ name: "", email: "", subject: "", message: "" });
    const [submitting, setSubmitting] = useState(false);

    const handleInquirySubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const res = await fetch(apiUrl("/api/support-inquiries/"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(inquiryForm),
            });
            if (!res.ok) throw new Error("Unable to send support message.");
            showToast("Inquiry submitted. Our support team will reply soon.", "success");
            setInquiryForm({ name: "", email: "", subject: "", message: "" });
        } catch (err) {
            showToast(err.message || "Submission failed.", "error");
        } finally {
            setSubmitting(false);
        }
    };

    usePageTitle(
        "About LoyalKart",
        "Learn about LoyalKart's mission, curated quality standards, and customer-first philosophy."
    );

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    return (
        <div className="about-page-wrap">
            <div className="about-top-nav">
                <button type="button" onClick={() => navigate("/")} className="back-btn">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back to Shopping</span>
                </button>
            </div>

            <section className="about-hero">
                <div className="about-hero-content">
                    <p className="about-kicker">OUR STORY</p>
                    <h1>About LoyalKart</h1>
                    <p>
                        Redefining everyday online shopping with thoughtfully curated products and attentive customer care.
                    </p>
                </div>
            </section>

            <section className="about-container">
                <div className="about-section">
                    <div className="about-text">
                        <h2>Our Story</h2>
                        <p>
                            {storeConfig?.about_us_content ||
                                "Founded with a focus on lasting quality, LoyalKart began as a simple idea: create a curated marketplace where thoughtful design meets everyday value. Online shopping often feels noisy and impersonal, so we set out to build a storefront with the calm clarity of a neighborhood boutique."}
                        </p>
                        <p>
                            Today, we serve customers worldwide across electronics, apparel, and daily essentials. Every item added to our catalog is evaluated for reliability, utility, and finish before it reaches your door.
                        </p>
                    </div>
                    <div className="about-image-grid">
                        <img
                            src="https://images.unsplash.com/photo-1542744173-8e7e53415bb0?q=80&w=1470&auto=format&fit=crop"
                            alt="LoyalKart product curation team meeting"
                            className="tall"
                            loading="lazy"
                        />
                        <img
                            src="https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=1470&auto=format&fit=crop"
                            alt="Customer support and order preparation"
                            loading="lazy"
                        />
                        <img
                            src="https://images.unsplash.com/photo-1600880292203-757bb62b4baf?q=80&w=1470&auto=format&fit=crop"
                            alt="Fulfillment and logistics team"
                            loading="lazy"
                        />
                    </div>
                </div>

                <div className="about-section reverse">
                    <div className="about-text">
                        <h2>Our Mission</h2>
                        <p>
                            Our mission is to make well-crafted essentials accessible without unnecessary markups. Everyone deserves products that hold up to daily use and bring quiet satisfaction to everyday routines.
                        </p>
                        <p>
                            We prioritize transparent pricing, dependable fulfillment, and a shopping experience that respects your time—guided by integrity, care, and continuous refinement.
                        </p>
                    </div>
                    <div className="about-image-grid">
                        <img
                            src="https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=1469&auto=format&fit=crop"
                            alt="LoyalKart studio workspace"
                            className="tall"
                            loading="lazy"
                        />
                        <img
                            src="https://images.unsplash.com/photo-1521737604893-d14cc237f11d?q=80&w=1484&auto=format&fit=crop"
                            alt="Design and merchandising collaboration"
                            loading="lazy"
                        />
                        <img
                            src="https://images.unsplash.com/photo-1517048676732-d65bc937f952?q=80&w=1470&auto=format&fit=crop"
                            alt="Quality review session"
                            loading="lazy"
                        />
                    </div>
                </div>
            </section>

            <section className="about-values">
                <div className="about-values-container">
                    <p className="about-kicker">WHAT WE STAND FOR</p>
                    <h2>Why Shop with LoyalKart</h2>
                    <div className="values-grid">
                        <div className="value-card">
                            <div className="value-icon">
                                <Gem size={24} aria-hidden="true" />
                            </div>
                            <h3>Vetted Quality</h3>
                            <p>Every item in our store is evaluated to ensure it meets strict standards for durability, materials, and design.</p>
                        </div>
                        <div className="value-card">
                            <div className="value-icon">
                                <Rocket size={24} aria-hidden="true" />
                            </div>
                            <h3>Reliable Dispatch</h3>
                            <p>Orders are processed within 1–2 business days with trusted carriers so your delivery arrives securely on time.</p>
                        </div>
                        <div className="value-card">
                            <div className="value-icon">
                                <ShieldCheck size={24} aria-hidden="true" />
                            </div>
                            <h3>Protected Checkout</h3>
                            <p>Your account and payment preferences are protected with encrypted connections and flexible payment options.</p>
                        </div>
                    </div>
                </div>
            </section>

            <section className="about-container" style={{ marginTop: 28, marginBottom: 40 }}>
                <div style={{ background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: 16, padding: 24 }}>
                    <h2 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <MessageSquare size={18} aria-hidden="true" /> Contact Customer Support
                    </h2>
                    <p style={{ color: "var(--color-muted)", fontSize: 14, marginBottom: 14 }}>
                        Have a question about an order, product variation, or return? Send a ticket directly to our support team.
                    </p>
                    <form onSubmit={handleInquirySubmit} style={{ display: "grid", gap: 12 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                            <input
                                type="text"
                                className="field-input"
                                placeholder="Your name *"
                                value={inquiryForm.name}
                                onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                                required
                            />
                            <input
                                type="email"
                                className="field-input"
                                placeholder="Your email *"
                                value={inquiryForm.email}
                                onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                                required
                            />
                        </div>
                        <input
                            type="text"
                            className="field-input"
                            placeholder="Subject *"
                            value={inquiryForm.subject}
                            onChange={(e) => setInquiryForm({ ...inquiryForm, subject: e.target.value })}
                            required
                        />
                        <textarea
                            rows={3}
                            className="field-input"
                            placeholder="How can we help? *"
                            value={inquiryForm.message}
                            onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })}
                            required
                        />
                        <div>
                            <button type="submit" className="btn btn-primary" disabled={submitting}>
                                {submitting ? "Sending..." : "Submit Support Ticket"}
                            </button>
                        </div>
                    </form>
                </div>
            </section>
        </div>
    );
};

export default About;

import { useCallback, useEffect, useState } from "react";
import { Tag, Zap, ShoppingBag, Send, Trash2 } from "lucide-react";
import { authFetch } from "../../utils/auth";
import { apiUrl } from "../../utils/api";
import { useToast } from "../../context/ToastContext";

const EMPTY_COUPON = {
    code: "",
    discount_type: "percent",
    discount_value: "10",
    min_order_amount: "0",
    expires_at: "",
    is_active: true,
};

const EMPTY_FLASH = {
    title: "",
    category: "",
    discount_percent: "20",
    starts_at: "",
    ends_at: "",
    is_active: true,
};

const AdminSection4Marketing = () => {
    const { showToast } = useToast();
    const [subTab, setSubTab] = useState("coupons"); // coupons | flash | abandoned
    const [coupons, setCoupons] = useState([]);
    const [flashSales, setFlashSales] = useState([]);
    const [categories, setCategories] = useState([]);
    const [abandonedCarts, setAbandonedCarts] = useState([]);
    const [loading, setLoading] = useState(true);

    const [couponForm, setCouponForm] = useState(EMPTY_COUPON);
    const [flashForm, setFlashForm] = useState(EMPTY_FLASH);

    const loadMarketing = useCallback(async () => {
        setLoading(true);
        try {
            const [cRes, fRes, aRes, catRes] = await Promise.all([
                authFetch(apiUrl("/api/admin/marketing/coupons/")),
                authFetch(apiUrl("/api/admin/marketing/flash-sales/")),
                authFetch(apiUrl("/api/admin/marketing/abandoned-carts/")),
                authFetch(apiUrl("/api/category/")),
            ]);
            const cData = await cRes.json();
            const fData = await fRes.json();
            const aData = await aRes.json();
            const catData = await catRes.json();

            if (!cRes.ok) throw new Error(cData.error || "Failed to load marketing tools.");
            setCoupons(Array.isArray(cData) ? cData : []);
            if (fRes.ok) setFlashSales(Array.isArray(fData) ? fData : []);
            if (aRes.ok) setAbandonedCarts(Array.isArray(aData) ? aData : []);
            if (catRes.ok) setCategories(Array.isArray(catData) ? catData : catData.results || []);
        } catch (err) {
            showToast(err.message || "Error loading marketing section.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(() => {
            if (active) loadMarketing();
        });
        return () => {
            active = false;
        };
    }, [loadMarketing]);

    const handleCreateCoupon = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                ...couponForm,
                expires_at: couponForm.expires_at ? new Date(couponForm.expires_at).toISOString() : null,
            };
            const res = await authFetch(apiUrl("/api/admin/marketing/coupons/"), {
                method: "POST",
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Could not create coupon.");
            }
            showToast(`Promo code ${data.code} saved.`, "success");
            setCouponForm(EMPTY_COUPON);
            await loadMarketing();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleToggleCoupon = async (coupon) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/marketing/coupons/${coupon.id}/`), {
                method: "PATCH",
                body: JSON.stringify({ is_active: !coupon.is_active }),
            });
            if (!res.ok) throw new Error("Failed to toggle coupon.");
            await loadMarketing();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleDeleteCoupon = async (id) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/marketing/coupons/${id}/`), {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Delete failed.");
            showToast("Coupon removed.", "success");
            await loadMarketing();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleCreateFlashSale = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                ...flashForm,
                category: flashForm.category ? Number(flashForm.category) : null,
                starts_at: new Date(flashForm.starts_at).toISOString(),
                ends_at: new Date(flashForm.ends_at).toISOString(),
            };
            const res = await authFetch(apiUrl("/api/admin/marketing/flash-sales/"), {
                method: "POST",
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Failed to schedule flash sale.");
            }
            showToast("Flash sale scheduled.", "success");
            setFlashForm(EMPTY_FLASH);
            await loadMarketing();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleDeleteFlashSale = async (id) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/marketing/flash-sales/${id}/`), {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Delete failed.");
            showToast("Flash sale deleted.", "success");
            await loadMarketing();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleSendAbandonedReminder = async (cartId) => {
        try {
            const res = await authFetch(
                apiUrl(`/api/admin/marketing/abandoned-carts/${cartId}/remind/`),
                { method: "POST" }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Unable to send reminder email.");
            }
            showToast(data.message || "Reminder sent.", "success");
            await loadMarketing();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    return (
        <div className="admin-section-content">
            <div className="admin-section-header">
                <div>
                    <p className="admin-section-kicker">SECTION 4</p>
                    <h2>Sales, Marketing &amp; Promotions</h2>
                    <p>Create discount codes (percentage, fixed, BOGO, free shipping), schedule category flash sales, and recover abandoned shopping carts.</p>
                </div>
            </div>

            <div className="admin-subtabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "coupons"}
                    className={`admin-subtab ${subTab === "coupons" ? "active" : ""}`}
                    onClick={() => setSubTab("coupons")}
                >
                    <Tag size={14} aria-hidden="true" /> Discounts &amp; Coupons ({coupons.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "flash"}
                    className={`admin-subtab ${subTab === "flash" ? "active" : ""}`}
                    onClick={() => setSubTab("flash")}
                >
                    <Zap size={14} aria-hidden="true" /> Flash Sales ({flashSales.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "abandoned"}
                    className={`admin-subtab ${subTab === "abandoned" ? "active" : ""}`}
                    onClick={() => setSubTab("abandoned")}
                >
                    <ShoppingBag size={14} aria-hidden="true" /> Abandoned Carts ({abandonedCarts.length})
                </button>
            </div>

            {subTab === "coupons" && (
                <div className="admin-split-grid">
                    <form className="admin-card admin-form-panel" onSubmit={handleCreateCoupon}>
                        <h3>Create Promo Code</h3>
                        <div className="field-group">
                            <label className="field-label">Coupon Code *</label>
                            <input
                                type="text"
                                className="field-input"
                                placeholder="e.g. SAVE20 or BOGO50"
                                value={couponForm.code}
                                onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Offer Type *</label>
                            <select
                                className="field-input"
                                value={couponForm.discount_type}
                                onChange={(e) => setCouponForm({ ...couponForm, discount_type: e.target.value })}
                            >
                                <option value="percent">Percentage Discount (%)</option>
                                <option value="fixed">Fixed Amount ($)</option>
                                <option value="bogo">Buy One Get One (BOGO)</option>
                                <option value="free_shipping">Free Shipping</option>
                            </select>
                        </div>
                        <div className="field-group">
                            <label className="field-label">Discount Value</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={couponForm.discount_value}
                                onChange={(e) => setCouponForm({ ...couponForm, discount_value: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Minimum Order Amount ($)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={couponForm.min_order_amount}
                                onChange={(e) => setCouponForm({ ...couponForm, min_order_amount: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Expires At (optional)</label>
                            <input
                                type="datetime-local"
                                className="field-input"
                                value={couponForm.expires_at}
                                onChange={(e) => setCouponForm({ ...couponForm, expires_at: e.target.value })}
                            />
                        </div>
                        <button type="submit" className="btn-admin-primary">
                            Save Coupon
                        </button>
                    </form>

                    <div className="admin-card admin-table-card">
                        {loading ? (
                            <div className="admin-loading-box">Loading coupons...</div>
                        ) : (
                            <div className="admin-table-wrap">
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th>Code</th>
                                            <th>Type &amp; Value</th>
                                            <th>Min Order</th>
                                            <th>Status</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {coupons.map((c) => (
                                            <tr key={c.id}>
                                                <td><code><strong>{c.code}</strong></code></td>
                                                <td>
                                                    {c.discount_type === "percent"
                                                        ? `${c.discount_value}% off`
                                                        : c.discount_type === "fixed"
                                                        ? `$${c.discount_value} off`
                                                        : c.discount_type === "bogo"
                                                        ? "BOGO (50% promo)"
                                                        : "Free Shipping"}
                                                </td>
                                                <td>${Number(c.min_order_amount).toFixed(2)}</td>
                                                <td>
                                                    <span className={`admin-pill ${c.is_active ? "is-success" : ""}`}>
                                                        {c.is_active ? "Active" : "Paused"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="admin-row-actions">
                                                        <button
                                                            type="button"
                                                            className="btn-admin-ghost btn-sm"
                                                            onClick={() => handleToggleCoupon(c)}
                                                        >
                                                            {c.is_active ? "Pause" : "Activate"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-admin-danger btn-sm"
                                                            onClick={() => handleDeleteCoupon(c.id)}
                                                            aria-label={`Delete ${c.code}`}
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {subTab === "flash" && (
                <div className="admin-split-grid">
                    <form className="admin-card admin-form-panel" onSubmit={handleCreateFlashSale}>
                        <h3>Schedule Flash Sale</h3>
                        <div className="field-group">
                            <label className="field-label">Campaign Title *</label>
                            <input
                                type="text"
                                className="field-input"
                                placeholder="e.g. Weekend Tech Drop"
                                value={flashForm.title}
                                onChange={(e) => setFlashForm({ ...flashForm, title: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Target Category</label>
                            <select
                                className="field-input"
                                value={flashForm.category}
                                onChange={(e) => setFlashForm({ ...flashForm, category: e.target.value })}
                            >
                                <option value="">All Store Categories</option>
                                {categories.map((cat) => (
                                    <option key={cat.id} value={cat.id}>
                                        {cat.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="field-group">
                            <label className="field-label">Discount Percentage (%) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="1"
                                max="90"
                                className="field-input"
                                value={flashForm.discount_percent}
                                onChange={(e) => setFlashForm({ ...flashForm, discount_percent: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Starts At *</label>
                            <input
                                type="datetime-local"
                                className="field-input"
                                value={flashForm.starts_at}
                                onChange={(e) => setFlashForm({ ...flashForm, starts_at: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Ends At *</label>
                            <input
                                type="datetime-local"
                                className="field-input"
                                value={flashForm.ends_at}
                                onChange={(e) => setFlashForm({ ...flashForm, ends_at: e.target.value })}
                                required
                            />
                        </div>
                        <button type="submit" className="btn-admin-primary">
                            Launch Flash Sale
                        </button>
                    </form>

                    <div className="admin-card admin-table-card">
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Campaign</th>
                                        <th>Category</th>
                                        <th>Discount</th>
                                        <th>Window</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {flashSales.map((fs) => (
                                        <tr key={fs.id}>
                                            <td><strong>{fs.title}</strong></td>
                                            <td>{fs.category_name || "All Categories"}</td>
                                            <td><span className="admin-pill is-warning">{fs.discount_percent}% OFF</span></td>
                                            <td>
                                                <small className="admin-muted-text">
                                                    {new Date(fs.starts_at).toLocaleDateString()} &rarr;{" "}
                                                    {new Date(fs.ends_at).toLocaleDateString()}
                                                </small>
                                            </td>
                                            <td>
                                                <button
                                                    type="button"
                                                    className="btn-admin-danger btn-sm"
                                                    onClick={() => handleDeleteFlashSale(fs.id)}
                                                >
                                                    Delete
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {subTab === "abandoned" && (
                <div className="admin-card admin-table-card">
                    <div className="admin-table-wrap">
                        <table className="admin-table">
                            <thead>
                                <tr>
                                    <th>Shopper</th>
                                    <th>Items in Cart</th>
                                    <th>Cart Subtotal</th>
                                    <th>Reminders Sent</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {abandonedCarts.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="admin-muted-text">
                                            No active abandoned carts right now.
                                        </td>
                                    </tr>
                                ) : (
                                    abandonedCarts.map((cart) => (
                                        <tr key={cart.cart_id}>
                                            <td>
                                                <strong>{cart.username}</strong>
                                                <div className="admin-muted-text">{cart.email || "No email"}</div>
                                            </td>
                                            <td>
                                                {cart.items_count} items (
                                                {cart.items.map((it) => `${it.product_name} ×${it.quantity}`).join(", ")}
                                                )
                                            </td>
                                            <td><strong>${cart.subtotal}</strong></td>
                                            <td>{cart.reminder_count}</td>
                                            <td>
                                                <button
                                                    type="button"
                                                    className="btn-admin-primary btn-sm"
                                                    onClick={() => handleSendAbandonedReminder(cart.cart_id)}
                                                >
                                                    <Send size={13} /> Send Reminder Email
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminSection4Marketing;

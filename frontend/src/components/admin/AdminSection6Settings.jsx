import { useCallback, useEffect, useState } from "react";
import { Globe, CreditCard, UserCheck, Trash2 } from "lucide-react";
import { authFetch } from "../../utils/auth";
import { apiUrl } from "../../utils/api";
import { useToast } from "../../context/ToastContext";

const EMPTY_STAFF_FORM = {
    username: "",
    email: "",
    password: "",
    role_label: "Warehouse Staff",
    can_manage_products: false,
    can_manage_orders: true,
    can_manage_customers: false,
    can_manage_marketing: false,
    can_view_analytics: false,
    can_manage_settings: false,
};

const PERMISSION_KEYS = [
    { key: "can_manage_products", label: "Products" },
    { key: "can_manage_orders", label: "Orders" },
    { key: "can_manage_customers", label: "Customers" },
    { key: "can_manage_marketing", label: "Marketing" },
    { key: "can_view_analytics", label: "Analytics" },
    { key: "can_manage_settings", label: "Settings" },
];

const AdminSection6Settings = () => {
    const { showToast } = useToast();
    const [subTab, setSubTab] = useState("content"); // content | payment_shipping | staff
    const [settingsForm, setSettingsForm] = useState(null);
    const [staffList, setStaffList] = useState([]);
    const [staffForm, setStaffForm] = useState(EMPTY_STAFF_FORM);
    const [savingSettings, setSavingSettings] = useState(false);
    const [savingStaff, setSavingStaff] = useState(false);
    const [loading, setLoading] = useState(true);

    const loadSettingsAndStaff = useCallback(async () => {
        setLoading(true);
        try {
            const [setRes, staffRes] = await Promise.all([
                authFetch(apiUrl("/api/admin/settings/")),
                authFetch(apiUrl("/api/admin/staff/")),
            ]);
            const setData = await setRes.json();
            const staffData = await staffRes.json();
            if (!setRes.ok) {
                throw new Error(setData.error || "Unable to load store settings.");
            }
            setSettingsForm(setData);
            if (staffRes.ok) {
                setStaffList(Array.isArray(staffData) ? staffData : []);
            }
        } catch (err) {
            showToast(err.message || "Error loading store configuration.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(() => {
            if (active) loadSettingsAndStaff();
        });
        return () => {
            active = false;
        };
    }, [loadSettingsAndStaff]);

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        if (!settingsForm) return;
        setSavingSettings(true);
        try {
            const res = await authFetch(apiUrl("/api/admin/settings/"), {
                method: "PATCH",
                body: JSON.stringify(settingsForm),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Failed to save settings.");
            }
            setSettingsForm(data);
            showToast("Website content and store rules updated.", "success");
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            setSavingSettings(false);
        }
    };

    const handleCreateStaff = async (e) => {
        e.preventDefault();
        setSavingStaff(true);
        try {
            const res = await authFetch(apiUrl("/api/admin/staff/"), {
                method: "POST",
                body: JSON.stringify(staffForm),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Unable to create staff account.");
            }
            showToast(`Sub-admin ${data.username} created.`, "success");
            setStaffForm(EMPTY_STAFF_FORM);
            await loadSettingsAndStaff();
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            setSavingStaff(false);
        }
    };

    const handleToggleStaffPerm = async (staff, key) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/staff/${staff.id}/`), {
                method: "PATCH",
                body: JSON.stringify({ [key]: !staff[key] }),
            });
            if (!res.ok) throw new Error("Failed to update staff permission.");
            await loadSettingsAndStaff();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleDeleteStaff = async (staff) => {
        if (!window.confirm(`Revoke admin access for "${staff.username}"?`)) return;
        try {
            const res = await authFetch(apiUrl(`/api/admin/staff/${staff.id}/`), {
                method: "DELETE",
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Unable to remove staff account.");
            showToast("Staff account revoked.", "success");
            await loadSettingsAndStaff();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    if (loading || !settingsForm) {
        return <div className="admin-loading-box">Loading store configuration...</div>;
    }

    return (
        <div className="admin-section-content">
            <div className="admin-section-header">
                <div>
                    <p className="admin-section-kicker">SECTION 6</p>
                    <h2>Website Content &amp; Store Settings</h2>
                    <p>Customize homepage banners, promotional popups, About/Return static pages, payment gateways, regional shipping rules, and sub-admin staff permissions.</p>
                </div>
            </div>

            <div className="admin-subtabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "content"}
                    className={`admin-subtab ${subTab === "content" ? "active" : ""}`}
                    onClick={() => setSubTab("content")}
                >
                    <Globe size={14} aria-hidden="true" /> Banners &amp; Pages
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "payment_shipping"}
                    className={`admin-subtab ${subTab === "payment_shipping" ? "active" : ""}`}
                    onClick={() => setSubTab("payment_shipping")}
                >
                    <CreditCard size={14} aria-hidden="true" /> Payment &amp; Shipping Rules
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "staff"}
                    className={`admin-subtab ${subTab === "staff" ? "active" : ""}`}
                    onClick={() => setSubTab("staff")}
                >
                    <UserCheck size={14} aria-hidden="true" /> Staff Permissions ({staffList.length})
                </button>
            </div>

            {subTab === "content" && (
                <form className="admin-card admin-form-panel" onSubmit={handleSaveSettings}>
                    <h3>Homepage Hero Banner, Promo Popup &amp; Static Copy</h3>
                    <div className="admin-form-grid">
                        <div className="field-group">
                            <label className="field-label">Store Name</label>
                            <input
                                type="text"
                                className="field-input"
                                value={settingsForm.store_name || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, store_name: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Hero Eyebrow / Kicker</label>
                            <input
                                type="text"
                                className="field-input"
                                value={settingsForm.hero_kicker || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, hero_kicker: e.target.value })}
                            />
                        </div>
                        <div className="field-group admin-col-span-full">
                            <label className="field-label">Homepage Hero Headline</label>
                            <input
                                type="text"
                                className="field-input"
                                value={settingsForm.hero_title || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, hero_title: e.target.value })}
                            />
                        </div>
                        <div className="field-group admin-col-span-full">
                            <label className="field-label">Homepage Hero Subtitle</label>
                            <textarea
                                rows={2}
                                className="field-input"
                                value={settingsForm.hero_subtitle || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, hero_subtitle: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Hero Banner Image URL (optional)</label>
                            <input
                                type="url"
                                className="field-input"
                                value={settingsForm.hero_banner_url || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, hero_banner_url: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Top Announcement Bar Text</label>
                            <input
                                type="text"
                                className="field-input"
                                value={settingsForm.announcement_text || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, announcement_text: e.target.value })}
                            />
                        </div>

                        <div className="field-group admin-col-span-full">
                            <label className="admin-checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={Boolean(settingsForm.promo_popup_enabled)}
                                    onChange={(e) =>
                                        setSettingsForm({ ...settingsForm, promo_popup_enabled: e.target.checked })
                                    }
                                />
                                <span>Enable Promotional Storefront Banner / Popup</span>
                            </label>
                        </div>
                        <div className="field-group">
                            <label className="field-label">Promo Popup Title</label>
                            <input
                                type="text"
                                className="field-input"
                                value={settingsForm.promo_popup_title || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, promo_popup_title: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Promo Popup Body</label>
                            <input
                                type="text"
                                className="field-input"
                                value={settingsForm.promo_popup_text || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, promo_popup_text: e.target.value })}
                            />
                        </div>

                        <div className="field-group admin-col-span-full">
                            <label className="field-label">About Us Page Copy</label>
                            <textarea
                                rows={3}
                                className="field-input"
                                value={settingsForm.about_us_content || ""}
                                onChange={(e) => setSettingsForm({ ...settingsForm, about_us_content: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Return Policy Copy</label>
                            <textarea
                                rows={3}
                                className="field-input"
                                value={settingsForm.return_policy_content || ""}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, return_policy_content: e.target.value })
                                }
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Shipping Policy Copy</label>
                            <textarea
                                rows={3}
                                className="field-input"
                                value={settingsForm.shipping_policy_content || ""}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, shipping_policy_content: e.target.value })
                                }
                            />
                        </div>
                    </div>
                    <div className="admin-form-footer">
                        <button type="submit" className="btn-admin-primary" disabled={savingSettings}>
                            {savingSettings ? "Saving..." : "Publish Content Updates"}
                        </button>
                    </div>
                </form>
            )}

            {subTab === "payment_shipping" && (
                <form className="admin-card admin-form-panel" onSubmit={handleSaveSettings}>
                    <h3>Payment Gateways &amp; Shipping / Tax Rules</h3>
                    <div className="admin-gateway-grid">
                        <label className="admin-checkbox-row">
                            <input
                                type="checkbox"
                                checked={Boolean(settingsForm.enable_cod)}
                                onChange={(e) => setSettingsForm({ ...settingsForm, enable_cod: e.target.checked })}
                            />
                            <span>Cash on Delivery (COD)</span>
                        </label>
                        <label className="admin-checkbox-row">
                            <input
                                type="checkbox"
                                checked={Boolean(settingsForm.enable_card)}
                                onChange={(e) => setSettingsForm({ ...settingsForm, enable_card: e.target.checked })}
                            />
                            <span>Credit / Debit Cards</span>
                        </label>
                        <label className="admin-checkbox-row">
                            <input
                                type="checkbox"
                                checked={Boolean(settingsForm.enable_upi)}
                                onChange={(e) => setSettingsForm({ ...settingsForm, enable_upi: e.target.checked })}
                            />
                            <span>UPI Instant Payments</span>
                        </label>
                        <label className="admin-checkbox-row">
                            <input
                                type="checkbox"
                                checked={Boolean(settingsForm.enable_wallets)}
                                onChange={(e) => setSettingsForm({ ...settingsForm, enable_wallets: e.target.checked })}
                            />
                            <span>Digital Wallets</span>
                        </label>
                    </div>

                    <div className="admin-form-grid">
                        <div className="field-group">
                            <label className="field-label">Free Shipping Threshold (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={settingsForm.free_shipping_threshold ?? "50.00"}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, free_shipping_threshold: e.target.value })
                                }
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Flat Shipping Rate (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={settingsForm.flat_shipping_rate ?? "5.99"}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, flat_shipping_rate: e.target.value })
                                }
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Shipping Rate per kg (₹)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={settingsForm.weight_rate_per_kg ?? "2.00"}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, weight_rate_per_kg: e.target.value })
                                }
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Tax Rate % (GST / VAT)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={settingsForm.tax_rate_percent ?? "8.00"}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, tax_rate_percent: e.target.value })
                                }
                            />
                        </div>
                        <div className="field-group admin-col-span-full">
                            <label className="field-label">Location-Based Shipping Rates &amp; Rules</label>
                            <textarea
                                rows={3}
                                className="field-input"
                                value={settingsForm.regional_shipping_rules || ""}
                                onChange={(e) =>
                                    setSettingsForm({ ...settingsForm, regional_shipping_rules: e.target.value })
                                }
                            />
                        </div>
                    </div>

                    <div className="admin-form-footer">
                        <button type="submit" className="btn-admin-primary" disabled={savingSettings}>
                            {savingSettings ? "Saving..." : "Save Payment & Shipping Rules"}
                        </button>
                    </div>
                </form>
            )}

            {subTab === "staff" && (
                <div className="admin-split-grid">
                    <form className="admin-card admin-form-panel" onSubmit={handleCreateStaff}>
                        <h3>Create Sub-Admin Account</h3>
                        <div className="field-group">
                            <label className="field-label">Username *</label>
                            <input
                                type="text"
                                className="field-input"
                                value={staffForm.username}
                                onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Email *</label>
                            <input
                                type="email"
                                className="field-input"
                                value={staffForm.email}
                                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Temporary Password *</label>
                            <input
                                type="password"
                                className="field-input"
                                value={staffForm.password}
                                onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Staff Role Label *</label>
                            <input
                                type="text"
                                className="field-input"
                                placeholder="e.g. Warehouse Manager, Support Lead"
                                value={staffForm.role_label}
                                onChange={(e) => setStaffForm({ ...staffForm, role_label: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Section Permissions</label>
                            <div className="admin-perm-checklist">
                                {PERMISSION_KEYS.map((perm) => (
                                    <label key={perm.key} className="admin-checkbox-row">
                                        <input
                                            type="checkbox"
                                            checked={Boolean(staffForm[perm.key])}
                                            onChange={(e) =>
                                                setStaffForm({ ...staffForm, [perm.key]: e.target.checked })
                                            }
                                        />
                                        <span>{perm.label}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                        <button type="submit" className="btn-admin-primary" disabled={savingStaff}>
                            {savingStaff ? "Creating..." : "Create Sub-Admin"}
                        </button>
                    </form>

                    <div className="admin-card admin-table-card">
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Staff Member</th>
                                        {PERMISSION_KEYS.map((p) => (
                                            <th key={p.key}>{p.label}</th>
                                        ))}
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {staffList.map((staff) => (
                                        <tr key={staff.id}>
                                            <td>
                                                <strong>{staff.username}</strong>
                                                <div className="admin-muted-text">{staff.role_label}</div>
                                            </td>
                                            {PERMISSION_KEYS.map((p) => (
                                                <td key={p.key}>
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(staff[p.key])}
                                                        onChange={() => handleToggleStaffPerm(staff, p.key)}
                                                        aria-label={`${staff.username} ${p.label}`}
                                                    />
                                                </td>
                                            ))}
                                            <td>
                                                <button
                                                    type="button"
                                                    className="btn-admin-danger btn-sm"
                                                    onClick={() => handleDeleteStaff(staff)}
                                                    aria-label={`Revoke ${staff.username}`}
                                                >
                                                    <Trash2 size={13} />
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
        </div>
    );
};

export default AdminSection6Settings;

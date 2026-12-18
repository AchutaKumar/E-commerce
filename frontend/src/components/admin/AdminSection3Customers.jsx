import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, Mail, MessageSquare, Star, KeyRound, X } from "lucide-react";
import { authFetch } from "../../utils/auth";
import { apiUrl } from "../../utils/api";
import { useToast } from "../../context/ToastContext";

const AdminSection3Customers = () => {
    const { showToast } = useToast();
    const [subTab, setSubTab] = useState("profiles"); // profiles | reviews | inquiries
    const [customers, setCustomers] = useState([]);
    const [reviews, setReviews] = useState([]);
    const [inquiries, setInquiries] = useState([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [loading, setLoading] = useState(true);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [manualPassword, setManualPassword] = useState("");

    const loadCrm = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (searchQuery.trim()) params.set("q", searchQuery.trim());
            const [custRes, feedbackRes] = await Promise.all([
                authFetch(apiUrl(`/api/admin/customers/?${params.toString()}`)),
                authFetch(apiUrl("/api/admin/crm/feedback/")),
            ]);
            const custData = await custRes.json();
            const feedbackData = await feedbackRes.json();
            if (!custRes.ok) {
                throw new Error(custData.error || "Unable to fetch customer profiles.");
            }
            setCustomers(Array.isArray(custData) ? custData : []);
            if (feedbackRes.ok) {
                setReviews(feedbackData.reviews || []);
                setInquiries(feedbackData.inquiries || []);
            }
        } catch (err) {
            showToast(err.message || "Error loading CRM data.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast, searchQuery]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(() => {
            if (active) loadCrm();
        });
        return () => {
            active = false;
        };
    }, [loadCrm]);

    const handleCustomerModerate = async (customerId, payload, successMessage) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/customers/${customerId}/`), {
                method: "PATCH",
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Moderation failed.");
            }
            showToast(successMessage || data.message || "Customer updated.", "success");
            setManualPassword("");
            await loadCrm();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleReviewUpdate = async (reviewId, payload) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/crm/reviews/${reviewId}/`), {
                method: "PATCH",
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error("Failed to update review.");
            showToast("Review updated.", "success");
            await loadCrm();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleReviewDelete = async (reviewId) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/crm/reviews/${reviewId}/`), {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Failed to delete review.");
            showToast("Review deleted.", "success");
            await loadCrm();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleInquiryUpdate = async (inquiryId, payload) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/crm/inquiries/${inquiryId}/`), {
                method: "PATCH",
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error("Failed to update support inquiry.");
            showToast("Inquiry updated.", "success");
            await loadCrm();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    return (
        <div className="admin-section-content">
            <div className="admin-section-header">
                <div>
                    <p className="admin-section-kicker">SECTION 3</p>
                    <h2>Customer Management (CRM)</h2>
                    <p>Inspect customer profiles and order histories, moderate accounts (VIP tier, block/suspend, password resets), and manage reviews &amp; support inquiries.</p>
                </div>
            </div>

            <div className="admin-subtabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "profiles"}
                    className={`admin-subtab ${subTab === "profiles" ? "active" : ""}`}
                    onClick={() => setSubTab("profiles")}
                >
                    Customer Profiles &amp; Moderation ({customers.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "reviews"}
                    className={`admin-subtab ${subTab === "reviews" ? "active" : ""}`}
                    onClick={() => setSubTab("reviews")}
                >
                    <Star size={14} aria-hidden="true" /> Product Reviews ({reviews.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "inquiries"}
                    className={`admin-subtab ${subTab === "inquiries" ? "active" : ""}`}
                    onClick={() => setSubTab("inquiries")}
                >
                    <MessageSquare size={14} aria-hidden="true" /> Support Inquiries ({inquiries.length})
                </button>
            </div>

            {subTab === "profiles" && (
                <>
                    <div className="admin-toolbar">
                        <input
                            type="search"
                            className="field-input admin-search-input"
                            placeholder="Search customers by username, email, or phone..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>

                    {selectedCustomer && (
                        <div className="admin-card admin-form-panel">
                            <div className="admin-card-head">
                                <h3>Customer Profile — {selectedCustomer.username}</h3>
                                <button
                                    type="button"
                                    className="admin-icon-close"
                                    onClick={() => setSelectedCustomer(null)}
                                    aria-label="Close customer profile"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="admin-profile-meta-grid">
                                <div><strong>Email:</strong> {selectedCustomer.email || "—"}</div>
                                <div><strong>Phone:</strong> {selectedCustomer.phone_number || "—"}</div>
                                <div><strong>Latest Address:</strong> {selectedCustomer.latest_address || "No orders shipped yet"}</div>
                                <div><strong>Lifetime Spend:</strong> ₹{selectedCustomer.total_spent} ({selectedCustomer.orders_count} orders)</div>
                            </div>

                            <div className="admin-moderation-bar">
                                <div className="field-group">
                                    <label className="field-label">Direct Password Override</label>
                                    <div className="admin-row-actions">
                                        <input
                                            type="password"
                                            className="field-input"
                                            placeholder="Enter new strong password"
                                            value={manualPassword}
                                            onChange={(e) => setManualPassword(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="btn-admin-primary btn-sm"
                                            onClick={() =>
                                                handleCustomerModerate(
                                                    selectedCustomer.id,
                                                    { action: "set_password", new_password: manualPassword },
                                                    "Customer password updated."
                                                )
                                            }
                                        >
                                            <KeyRound size={14} /> Set Password
                                        </button>
                                    </div>
                                </div>
                                <div className="admin-row-actions">
                                    <button
                                        type="button"
                                        className="btn-admin-ghost btn-sm"
                                        onClick={() =>
                                            handleCustomerModerate(selectedCustomer.id, { action: "send_reset" })
                                        }
                                    >
                                        <Mail size={14} /> Email Reset Link
                                    </button>
                                </div>
                            </div>

                            {selectedCustomer.recent_orders?.length > 0 && (
                                <div className="admin-table-wrap">
                                    <table className="admin-table">
                                        <thead>
                                            <tr>
                                                <th>Order #</th>
                                                <th>Tracking</th>
                                                <th>Status</th>
                                                <th>Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedCustomer.recent_orders.map((o) => (
                                                <tr key={o.id}>
                                                    <td>#{o.id}</td>
                                                    <td><code>{o.tracking_number}</code></td>
                                                    <td>{o.status_label}</td>
                                                    <td>₹{o.total_amount}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {loading ? (
                        <div className="admin-loading-box">Loading customer profiles...</div>
                    ) : (
                        <div className="admin-card admin-table-card">
                            <div className="admin-table-wrap">
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th>Customer</th>
                                            <th>Orders &amp; Spend</th>
                                            <th>Role / Tier</th>
                                            <th>Account Status</th>
                                            <th>Moderation</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {customers.map((c) => (
                                            <tr key={c.id}>
                                                <td>
                                                    <strong>{c.username}</strong>
                                                    <div className="admin-muted-text">{c.email}</div>
                                                </td>
                                                <td>
                                                    <strong>₹{c.total_spent}</strong>
                                                    <div className="admin-muted-text">{c.orders_count} orders</div>
                                                </td>
                                                <td>
                                                    <select
                                                        className="field-input admin-select-compact"
                                                        value={c.customer_tier}
                                                        onChange={(e) =>
                                                            handleCustomerModerate(
                                                                c.id,
                                                                { customer_tier: e.target.value },
                                                                `${c.username} set to ${e.target.value.toUpperCase()}.`
                                                            )
                                                        }
                                                        aria-label={`Tier for ${c.username}`}
                                                    >
                                                        <option value="standard">Standard Buyer</option>
                                                        <option value="vip">VIP Customer</option>
                                                    </select>
                                                </td>
                                                <td>
                                                    <span className={`admin-pill ${c.is_blocked ? "is-danger" : "is-success"}`}>
                                                        {c.is_blocked ? "Blocked" : "Active"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="admin-row-actions">
                                                        <button
                                                            type="button"
                                                            className="btn-admin-ghost btn-sm"
                                                            onClick={() => setSelectedCustomer(c)}
                                                        >
                                                            Profile &amp; History
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className={`btn-sm ${c.is_blocked ? "btn-admin-primary" : "btn-admin-danger"}`}
                                                            onClick={() =>
                                                                handleCustomerModerate(
                                                                    c.id,
                                                                    { is_blocked: !c.is_blocked },
                                                                    c.is_blocked ? "Account unblocked." : "Account blocked."
                                                                )
                                                            }
                                                        >
                                                            <ShieldAlert size={13} /> {c.is_blocked ? "Unblock" : "Block"}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}

            {subTab === "reviews" && (
                <div className="admin-stack-list">
                    {reviews.length === 0 ? (
                        <div className="admin-card admin-empty-box">No product reviews submitted yet.</div>
                    ) : (
                        reviews.map((rev) => (
                            <ReviewModerationCard
                                key={rev.id}
                                review={rev}
                                onUpdate={handleReviewUpdate}
                                onDelete={handleReviewDelete}
                            />
                        ))
                    )}
                </div>
            )}

            {subTab === "inquiries" && (
                <div className="admin-stack-list">
                    {inquiries.length === 0 ? (
                        <div className="admin-card admin-empty-box">No customer support inquiries right now.</div>
                    ) : (
                        inquiries.map((inq) => (
                            <InquiryCard key={inq.id} inquiry={inq} onUpdate={handleInquiryUpdate} />
                        ))
                    )}
                </div>
            )}
        </div>
    );
};

const ReviewModerationCard = ({ review, onUpdate, onDelete }) => {
    const [reply, setReply] = useState(review.admin_reply || "");

    return (
        <div className="admin-card admin-feedback-card">
            <div className="admin-card-head">
                <div>
                    <strong>{review.product_name}</strong> · Rating: {review.rating}/5 by {review.username}
                </div>
                <span className={`admin-pill ${review.is_approved ? "is-success" : "is-warning"}`}>
                    {review.is_approved ? "Approved" : "Hidden"}
                </span>
            </div>
            <p className="admin-feedback-body">{review.comment}</p>
            <div className="admin-feedback-controls">
                <input
                    type="text"
                    className="field-input"
                    placeholder="Official store reply..."
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                />
                <button
                    type="button"
                    className="btn-admin-primary btn-sm"
                    onClick={() => onUpdate(review.id, { admin_reply: reply })}
                >
                    Save Reply
                </button>
                <button
                    type="button"
                    className="btn-admin-ghost btn-sm"
                    onClick={() => onUpdate(review.id, { is_approved: !review.is_approved })}
                >
                    {review.is_approved ? "Hide" : "Approve"}
                </button>
                <button
                    type="button"
                    className="btn-admin-danger btn-sm"
                    onClick={() => onDelete(review.id)}
                >
                    Delete
                </button>
            </div>
        </div>
    );
};

const InquiryCard = ({ inquiry, onUpdate }) => {
    const [reply, setReply] = useState(inquiry.admin_reply || "");
    const [status, setStatus] = useState(inquiry.status || "open");

    return (
        <div className="admin-card admin-feedback-card">
            <div className="admin-card-head">
                <div>
                    <strong>{inquiry.subject}</strong> — {inquiry.name} ({inquiry.email})
                </div>
                <span className="admin-pill">{inquiry.status}</span>
            </div>
            <p className="admin-feedback-body">{inquiry.message}</p>
            <div className="admin-feedback-controls">
                <select
                    className="field-input admin-select-compact"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                </select>
                <input
                    type="text"
                    className="field-input"
                    placeholder="Write support response..."
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                />
                <button
                    type="button"
                    className="btn-admin-primary btn-sm"
                    onClick={() => onUpdate(inquiry.id, { status, admin_reply: reply })}
                >
                    Update Ticket
                </button>
            </div>
        </div>
    );
};

export default AdminSection3Customers;

import { useCallback, useEffect, useState } from "react";
import { FileText, Printer, RotateCcw, Truck, X } from "lucide-react";
import { authFetch } from "../../utils/auth";
import { apiUrl } from "../../utils/api";
import { useToast } from "../../context/ToastContext";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "processing", label: "Processing" },
    { value: "shipped", label: "Shipped" },
    { value: "out_for_delivery", label: "Out for Delivery" },
    { value: "delivered", label: "Delivered" },
    { value: "cancelled", label: "Cancelled" },
];

const RETURN_STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "refunded", label: "Refunded" },
    { value: "rejected", label: "Rejected" },
];

const AdminSection2Orders = () => {
    const { showToast } = useToast();
    const [subTab, setSubTab] = useState("orders"); // orders | returns
    const [orders, setOrders] = useState([]);
    const [returns, setReturns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [selectedOrder, setSelectedOrder] = useState(null);
    const [orderDraft, setOrderDraft] = useState({
        status: "pending",
        carrier: "",
        location: "",
        note: "",
        estimated_delivery: "",
    });
    const [updatingOrder, setUpdatingOrder] = useState(false);

    const [documentPreview, setDocumentPreview] = useState(null);

    const [newReturnForm, setNewReturnForm] = useState({
        order: "",
        reason: "",
        refund_amount: "",
        admin_note: "",
    });

    const loadOrdersAndReturns = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ scope: "all" });
            if (statusFilter) params.set("status", statusFilter);
            if (searchQuery.trim()) params.set("q", searchQuery.trim());

            const [ordersRes, returnsRes] = await Promise.all([
                authFetch(apiUrl(`/api/orders/?${params.toString()}`)),
                authFetch(apiUrl("/api/admin/returns/")),
            ]);
            const ordersData = await ordersRes.json();
            const returnsData = await returnsRes.json();
            if (!ordersRes.ok) {
                throw new Error(ordersData.error || "Unable to fetch orders.");
            }
            const nextOrders = Array.isArray(ordersData) ? ordersData : ordersData.results || [];
            setOrders(nextOrders);
            if (returnsRes.ok) {
                setReturns(Array.isArray(returnsData) ? returnsData : []);
            }
        } catch (err) {
            showToast(err.message || "Error loading fulfillment data.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast, statusFilter, searchQuery]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(() => {
            if (active) loadOrdersAndReturns();
        });
        return () => {
            active = false;
        };
    }, [loadOrdersAndReturns]);

    const openFulfillEditor = (order) => {
        setSelectedOrder(order);
        setOrderDraft({
            status: order.status || "pending",
            carrier: order.carrier || "LoyalKart Express",
            location: "",
            note: "",
            estimated_delivery: order.estimated_delivery || "",
        });
    };

    const handleUpdateOrder = async (e) => {
        e.preventDefault();
        if (!selectedOrder) return;
        setUpdatingOrder(true);
        try {
            const payload = { ...orderDraft };
            if (!payload.estimated_delivery) delete payload.estimated_delivery;
            const res = await authFetch(apiUrl(`/api/orders/${selectedOrder.id}/status/`), {
                method: "POST",
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to update order status.");
            }
            showToast(`Order #${selectedOrder.id} updated to ${data.status_label}.`, "success");
            setSelectedOrder(null);
            await loadOrdersAndReturns();
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            setUpdatingOrder(false);
        }
    };

    const handleOpenDocument = async (orderId, docType) => {
        try {
            const res = await authFetch(
                apiUrl(`/api/admin/orders/${orderId}/document/?type=${docType}`)
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Unable to generate document.");
            }
            setDocumentPreview(data);
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleCreateReturn = async (e) => {
        e.preventDefault();
        try {
            const res = await authFetch(apiUrl("/api/admin/returns/"), {
                method: "POST",
                body: JSON.stringify({
                    order: Number(newReturnForm.order),
                    reason: newReturnForm.reason,
                    refund_amount: newReturnForm.refund_amount || undefined,
                    admin_note: newReturnForm.admin_note,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Failed to log return.");
            }
            showToast("Return request created.", "success");
            setNewReturnForm({ order: "", reason: "", refund_amount: "", admin_note: "" });
            await loadOrdersAndReturns();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleReturnAction = async (retId, updates) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/returns/${retId}/`), {
                method: "PATCH",
                body: JSON.stringify(updates),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to update return.");
            }
            showToast("Return / refund updated.", "success");
            await loadOrdersAndReturns();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    return (
        <div className="admin-section-content">
            <div className="admin-section-header">
                <div>
                    <p className="admin-section-kicker">SECTION 2</p>
                    <h2>Order &amp; Fulfillment Management</h2>
                    <p>Process orders, update carrier tracking, print invoices/packing slips/shipping labels, and issue refunds with automatic restocking.</p>
                </div>
            </div>

            <div className="admin-subtabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "orders"}
                    className={`admin-subtab ${subTab === "orders" ? "active" : ""}`}
                    onClick={() => setSubTab("orders")}
                >
                    <Truck size={15} aria-hidden="true" /> Order Processing &amp; Labels ({orders.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "returns"}
                    className={`admin-subtab ${subTab === "returns" ? "active" : ""}`}
                    onClick={() => setSubTab("returns")}
                >
                    <RotateCcw size={15} aria-hidden="true" /> Returns &amp; Refunds ({returns.length})
                </button>
            </div>

            {subTab === "orders" && (
                <>
                    <div className="admin-toolbar">
                        <input
                            type="search"
                            className="field-input admin-search-input"
                            placeholder="Filter by Order #, Tracking ID, customer username, or email..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        <select
                            className="field-input admin-select-compact"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                        >
                            <option value="">All Statuses</option>
                            {STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {selectedOrder && (
                        <form className="admin-card admin-form-panel" onSubmit={handleUpdateOrder}>
                            <div className="admin-card-head">
                                <h3>
                                    Process Order #{selectedOrder.id} ({selectedOrder.tracking_number})
                                </h3>
                                <button
                                    type="button"
                                    className="admin-icon-close"
                                    onClick={() => setSelectedOrder(null)}
                                    aria-label="Close fulfillment form"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="admin-form-grid">
                                <div className="field-group">
                                    <label className="field-label">Order Status</label>
                                    <select
                                        className="field-input"
                                        value={orderDraft.status}
                                        onChange={(e) => setOrderDraft({ ...orderDraft, status: e.target.value })}
                                    >
                                        {STATUS_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="field-group">
                                    <label className="field-label">Carrier</label>
                                    <input
                                        type="text"
                                        className="field-input"
                                        value={orderDraft.carrier}
                                        onChange={(e) => setOrderDraft({ ...orderDraft, carrier: e.target.value })}
                                    />
                                </div>
                                <div className="field-group">
                                    <label className="field-label">Location Checkpoint</label>
                                    <input
                                        type="text"
                                        className="field-input"
                                        placeholder="e.g. Regional Distribution Hub"
                                        value={orderDraft.location}
                                        onChange={(e) => setOrderDraft({ ...orderDraft, location: e.target.value })}
                                    />
                                </div>
                                <div className="field-group">
                                    <label className="field-label">Estimated Delivery</label>
                                    <input
                                        type="date"
                                        className="field-input"
                                        value={orderDraft.estimated_delivery}
                                        onChange={(e) =>
                                            setOrderDraft({ ...orderDraft, estimated_delivery: e.target.value })
                                        }
                                    />
                                </div>
                                <div className="field-group admin-col-span-full">
                                    <label className="field-label">Tracking Timeline Note</label>
                                    <input
                                        type="text"
                                        className="field-input"
                                        placeholder="Optional message sent to customer notifications..."
                                        value={orderDraft.note}
                                        onChange={(e) => setOrderDraft({ ...orderDraft, note: e.target.value })}
                                    />
                                </div>
                            </div>
                            <div className="admin-form-footer">
                                <button
                                    type="button"
                                    className="btn-admin-ghost"
                                    onClick={() => setSelectedOrder(null)}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn-admin-primary" disabled={updatingOrder}>
                                    {updatingOrder ? "Updating..." : "Save Fulfillment Update"}
                                </button>
                            </div>
                        </form>
                    )}

                    {loading ? (
                        <div className="admin-loading-box">Loading orders...</div>
                    ) : (
                        <div className="admin-card admin-table-card">
                            <div className="admin-table-wrap">
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th>Order / Tracking</th>
                                            <th>Customer</th>
                                            <th>Total</th>
                                            <th>Status</th>
                                            <th>Documents</th>
                                            <th>Process</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {orders.map((order) => (
                                            <tr key={order.id}>
                                                <td>
                                                    <strong>#{order.id}</strong>
                                                    <div className="admin-muted-text">
                                                        <code>{order.tracking_number}</code>
                                                    </div>
                                                </td>
                                                <td>
                                                    <div>{order.customer_username || "Guest"}</div>
                                                    <small className="admin-muted-text">{order.phone_number}</small>
                                                </td>
                                                <td>
                                                    <strong>₹{Number(order.total_amount).toFixed(2)}</strong>
                                                    {order.coupon_code && (
                                                        <div className="admin-muted-text">Code: {order.coupon_code}</div>
                                                    )}
                                                </td>
                                                <td>
                                                    <span className={`admin-pill status-${order.status}`}>
                                                        {order.status_label || order.status}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="admin-row-actions">
                                                        <button
                                                            type="button"
                                                            className="btn-admin-ghost btn-sm"
                                                            onClick={() => handleOpenDocument(order.id, "invoice")}
                                                        >
                                                            <FileText size={13} /> Invoice
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-admin-ghost btn-sm"
                                                            onClick={() => handleOpenDocument(order.id, "packing_slip")}
                                                        >
                                                            Slip
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-admin-ghost btn-sm"
                                                            onClick={() => handleOpenDocument(order.id, "label")}
                                                        >
                                                            Label
                                                        </button>
                                                    </div>
                                                </td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="btn-admin-primary btn-sm"
                                                        onClick={() => openFulfillEditor(order)}
                                                    >
                                                        Update Status
                                                    </button>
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

            {subTab === "returns" && (
                <div className="admin-split-grid">
                    <form className="admin-card admin-form-panel" onSubmit={handleCreateReturn}>
                        <h3>Log Return Request</h3>
                        <div className="field-group">
                            <label className="field-label">Order ID *</label>
                            <select
                                className="field-input"
                                value={newReturnForm.order}
                                onChange={(e) => setNewReturnForm({ ...newReturnForm, order: e.target.value })}
                                required
                            >
                                <option value="">Choose order...</option>
                                {orders.map((o) => (
                                    <option key={o.id} value={o.id}>
                                        #{o.id} — {o.customer_username} (₹{o.total_amount})
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="field-group">
                            <label className="field-label">Return Reason *</label>
                            <textarea
                                rows={3}
                                className="field-input"
                                value={newReturnForm.reason}
                                onChange={(e) => setNewReturnForm({ ...newReturnForm, reason: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Refund Amount (optional, defaults to full order)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="field-input"
                                value={newReturnForm.refund_amount}
                                onChange={(e) =>
                                    setNewReturnForm({ ...newReturnForm, refund_amount: e.target.value })
                                }
                            />
                        </div>
                        <button type="submit" className="btn-admin-primary">
                            Create Return Request
                        </button>
                    </form>

                    <div className="admin-card admin-table-card">
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Return</th>
                                        <th>Reason</th>
                                        <th>Refund</th>
                                        <th>Status</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {returns.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="admin-muted-text">
                                                No return requests logged yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        returns.map((ret) => (
                                            <tr key={ret.id}>
                                                <td>
                                                    <strong>Order #{ret.order}</strong>
                                                    <div className="admin-muted-text">{ret.tracking_number}</div>
                                                </td>
                                                <td>{ret.reason}</td>
                                                <td>₹{Number(ret.refund_amount || 0).toFixed(2)}</td>
                                                <td>
                                                    <span className="admin-pill">
                                                        {ret.status} {ret.restocked ? "· Restocked" : ""}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="admin-row-actions">
                                                        <select
                                                            className="field-input admin-select-compact"
                                                            value={ret.status}
                                                            onChange={(e) =>
                                                                handleReturnAction(ret.id, { status: e.target.value })
                                                            }
                                                            aria-label={`Return ${ret.id} status`}
                                                        >
                                                            {RETURN_STATUS_OPTIONS.map((opt) => (
                                                                <option key={opt.value} value={opt.value}>
                                                                    {opt.label}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        {!ret.restocked && (
                                                            <button
                                                                type="button"
                                                                className="btn-admin-primary btn-sm"
                                                                onClick={() =>
                                                                    handleReturnAction(ret.id, {
                                                                        status: "refunded",
                                                                        restock: true,
                                                                    })
                                                                }
                                                            >
                                                                Refund &amp; Restock
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Printable Invoice / Packing Slip / Shipping Label Modal */}
            {documentPreview && (
                <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
                    <div className="admin-modal-sheet printable-document">
                        <div className="admin-card-head no-print">
                            <h3>
                                {documentPreview.document_type === "invoice"
                                    ? "Tax Invoice"
                                    : documentPreview.document_type === "packing_slip"
                                    ? "Packing Slip"
                                    : "Shipping Label"}{" "}
                                — Order #{documentPreview.order.id}
                            </h3>
                            <div className="admin-row-actions">
                                <button
                                    type="button"
                                    className="btn-admin-primary btn-sm"
                                    onClick={() => window.print()}
                                >
                                    <Printer size={14} /> Print
                                </button>
                                <button
                                    type="button"
                                    className="admin-icon-close"
                                    onClick={() => setDocumentPreview(null)}
                                    aria-label="Close document preview"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        <div className="doc-print-body">
                            <div className="doc-brand-row">
                                <div>
                                    <h4>{documentPreview.store_name}</h4>
                                    <p>Order #{documentPreview.order.id} · Tracking: <strong>{documentPreview.order.tracking_number}</strong></p>
                                    <p>Carrier: {documentPreview.order.carrier || "Standard Courier"}</p>
                                </div>
                                <div className="doc-meta-right">
                                    <strong>{documentPreview.document_type.replace("_", " ").toUpperCase()}</strong>
                                    <p>{new Date(documentPreview.generated_at).toLocaleString()}</p>
                                </div>
                            </div>

                            <div className="doc-ship-box">
                                <strong>Ship To: {documentPreview.order.customer_username}</strong>
                                <p>{documentPreview.order.shipping_address || "No shipping address on file"}</p>
                                <p>Phone: {documentPreview.order.phone_number || "N/A"}</p>
                            </div>

                            {documentPreview.document_type !== "label" && (
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th>Item</th>
                                            <th>Qty</th>
                                            {documentPreview.document_type === "invoice" && <th>Price</th>}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(documentPreview.order.items || []).map((item) => (
                                            <tr key={item.id}>
                                                <td>{item.product_name}</td>
                                                <td>{item.quantity}</td>
                                                {documentPreview.document_type === "invoice" && (
                                                    <td>₹{Number(item.price).toFixed(2)}</td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}

                            {documentPreview.document_type === "invoice" && (
                                <div className="doc-totals-box">
                                    <p>Tax Rate: {documentPreview.tax_rate_percent}%</p>
                                    <p>Total Paid: <strong>₹{Number(documentPreview.order.total_amount).toFixed(2)}</strong></p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminSection2Orders;

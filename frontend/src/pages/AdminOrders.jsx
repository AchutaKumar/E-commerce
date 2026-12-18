import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, BellRing, CheckCircle2, Package, PlusSquare, Search, Truck } from "lucide-react";
import { authFetch } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { useNotifications } from "../context/NotificationContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/AdminOrders.css";

const STATUS_OPTIONS = [
    { value: "pending", label: "Order Placed" },
    { value: "processing", label: "Processing" },
    { value: "shipped", label: "Shipped" },
    { value: "out_for_delivery", label: "Out for Delivery" },
    { value: "delivered", label: "Delivered" },
    { value: "cancelled", label: "Cancelled" },
];

function AdminOrders() {
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { refreshNotifications } = useNotifications();

    usePageTitle("Manage Orders — Admin");

    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [drafts, setDrafts] = useState({});
    const [savingId, setSavingId] = useState(null);

    const fetchAllOrders = useCallback(async () => {
        try {
            const params = new URLSearchParams({ scope: "all" });
            if (statusFilter !== "all") params.set("status", statusFilter);
            if (searchQuery.trim()) params.set("q", searchQuery.trim());

            const res = await authFetch(apiUrl(`/api/orders/?${params.toString()}`));
            if (res.ok) {
                const data = await res.json();
                const list = Array.isArray(data) ? data : [];
                setOrders(list);
                setDrafts((prev) => {
                    const next = { ...prev };
                    list.forEach((order) => {
                        if (!next[order.id]) {
                            next[order.id] = {
                                status: order.status,
                                location: "",
                                note: "",
                                carrier: order.carrier || "LoyalKart Express",
                            };
                        }
                    });
                    return next;
                });
            }
        } catch (err) {
            console.error("Failed to fetch admin orders:", err);
            showToast("Could not load orders.", "error");
        } finally {
            setLoading(false);
        }
    }, [statusFilter, searchQuery, showToast]);

    useEffect(() => {
        const load = async () => {
            await fetchAllOrders();
        };
        load();
    }, [fetchAllOrders]);

    const updateDraft = (orderId, field, value) => {
        setDrafts((prev) => ({
            ...prev,
            [orderId]: {
                ...(prev[orderId] || {}),
                [field]: value,
            },
        }));
    };

    const handleUpdateStatus = async (order) => {
        const draft = drafts[order.id] || { status: order.status };
        setSavingId(order.id);
        try {
            const res = await authFetch(apiUrl(`/api/orders/${order.id}/status/`), {
                method: "POST",
                body: JSON.stringify({
                    status: draft.status,
                    note: draft.note || "",
                    location: draft.location || "",
                    carrier: draft.carrier || order.carrier,
                }),
            });

            if (res.ok) {
                const updated = await res.json();
                setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
                setDrafts((prev) => ({
                    ...prev,
                    [order.id]: {
                        status: updated.status,
                        location: "",
                        note: "",
                        carrier: updated.carrier || "LoyalKart Express",
                    },
                }));
                showToast(
                    `Order #${order.id} updated to "${updated.status_label}" and customer notified.`,
                    "success"
                );
                refreshNotifications({ announceNew: false });
            } else {
                const err = await res.json();
                showToast(err.error || "Failed to update order status.", "error");
            }
        } catch {
            showToast("Network error while updating order.", "error");
        } finally {
            setSavingId(null);
        }
    };

    return (
        <div className="admin-orders-wrapper">
            <div className="admin-orders-container">
                <div className="page-breadcrumb-bar">
                    <button type="button" onClick={() => navigate(-1)} className="back-btn">
                        <ArrowLeft size={16} aria-hidden="true" />
                        <span>Back</span>
                    </button>

                    <Link to="/admin/add-product" className="btn btn-secondary btn-sm">
                        <PlusSquare size={14} aria-hidden="true" />
                        <span>Add Product</span>
                    </Link>
                </div>

                <header className="admin-orders-header">
                    <div>
                        <p className="admin-orders-kicker">FULFILLMENT &amp; NOTIFICATIONS</p>
                        <h1>Manage Customer Orders</h1>
                        <p>Update shipment statuses to log timeline checkpoints and notify customers automatically.</p>
                    </div>

                    <form
                        className="admin-orders-search"
                        onSubmit={(e) => {
                            e.preventDefault();
                            fetchAllOrders();
                        }}
                    >
                        <div className="track-lookup-input-wrap">
                            <Search size={16} aria-hidden="true" />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search ID, LK-tracking, customer…"
                                className="track-lookup-input"
                            />
                        </div>
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="field-select admin-filter-select"
                            aria-label="Filter orders by status"
                        >
                            <option value="all">All Statuses</option>
                            {STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </form>
                </header>

                {loading ? (
                    <div className="admin-orders-list">
                        <div className="skeleton-box admin-order-skeleton" />
                        <div className="skeleton-box admin-order-skeleton" />
                    </div>
                ) : orders.length === 0 ? (
                    <div className="empty-state-panel">
                        <div className="empty-state-icon">
                            <Package size={26} />
                        </div>
                        <h2>No matching orders</h2>
                        <p>No customer orders match the selected status or search query.</p>
                    </div>
                ) : (
                    <div className="admin-orders-list">
                        {orders.map((order) => {
                            const draft = drafts[order.id] || {
                                status: order.status,
                                location: "",
                                note: "",
                                carrier: order.carrier || "LoyalKart Express",
                            };
                            return (
                                <article key={order.id} className="admin-order-card">
                                    <div className="admin-order-top">
                                        <div>
                                            <div className="admin-order-title-line">
                                                <h2>Order #{order.id}</h2>
                                                <span className={`order-status-pill status-${order.status}`}>
                                                    {order.status_label}
                                                </span>
                                            </div>
                                            <p className="admin-order-sub">
                                                Customer: <strong>{order.customer_username || order.shipping_name}</strong> &middot; Tracking:{" "}
                                                <strong>{order.tracking_number}</strong> &middot; Total:{" "}
                                                <strong>₹{parseFloat(order.total_amount).toFixed(2)}</strong>
                                            </p>
                                        </div>

                                        <Link to={`/orders/${order.id}`} className="btn btn-secondary btn-sm">
                                            <Truck size={14} aria-hidden="true" />
                                            <span>View Timeline</span>
                                        </Link>
                                    </div>

                                    <div className="admin-order-controls">
                                        <div className="field-group">
                                            <label className="field-label" htmlFor={`status-${order.id}`}>
                                                Order Status
                                            </label>
                                            <select
                                                id={`status-${order.id}`}
                                                value={draft.status}
                                                onChange={(e) => updateDraft(order.id, "status", e.target.value)}
                                                className="field-select"
                                            >
                                                {STATUS_OPTIONS.map((opt) => (
                                                    <option key={opt.value} value={opt.value}>
                                                        {opt.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="field-group">
                                            <label className="field-label" htmlFor={`carrier-${order.id}`}>
                                                Carrier
                                            </label>
                                            <input
                                                id={`carrier-${order.id}`}
                                                type="text"
                                                value={draft.carrier}
                                                onChange={(e) => updateDraft(order.id, "carrier", e.target.value)}
                                                placeholder="LoyalKart Express"
                                                className="field-input"
                                            />
                                        </div>

                                        <div className="field-group">
                                            <label className="field-label" htmlFor={`location-${order.id}`}>
                                                Current Location (Optional)
                                            </label>
                                            <input
                                                id={`location-${order.id}`}
                                                type="text"
                                                value={draft.location}
                                                onChange={(e) => updateDraft(order.id, "location", e.target.value)}
                                                placeholder="e.g. Chicago Hub"
                                                className="field-input"
                                            />
                                        </div>

                                        <div className="field-group">
                                            <label className="field-label" htmlFor={`note-${order.id}`}>
                                                Notification Note (Optional)
                                            </label>
                                            <input
                                                id={`note-${order.id}`}
                                                type="text"
                                                value={draft.note}
                                                onChange={(e) => updateDraft(order.id, "note", e.target.value)}
                                                placeholder="e.g. Dispatched with courier"
                                                className="field-input"
                                            />
                                        </div>

                                        <div className="admin-order-save-col">
                                            <button
                                                type="button"
                                                className="btn btn-primary btn-full"
                                                onClick={() => handleUpdateStatus(order)}
                                                disabled={savingId === order.id}
                                            >
                                                {savingId === order.id ? (
                                                    <span>Updating…</span>
                                                ) : (
                                                    <>
                                                        <BellRing size={15} aria-hidden="true" />
                                                        <span>Update &amp; Notify</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    </div>

                                    {order.status_history?.length > 0 && (
                                        <p className="admin-order-latest-log">
                                            <CheckCircle2 size={14} aria-hidden="true" />
                                            <span>
                                                Latest update: {order.status_history[order.status_history.length - 1].note}
                                            </span>
                                        </p>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

export default AdminOrders;

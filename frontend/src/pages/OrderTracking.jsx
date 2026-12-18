import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
    ArrowLeft,
    Bell,
    Check,
    CheckCircle2,
    Clock,
    Copy,
    MapPin,
    Package,
    PackageCheck,
    RefreshCw,
    Search,
    ShoppingBag,
    Truck,
    XCircle,
} from "lucide-react";
import { authFetch } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { useNotifications } from "../context/NotificationContext";
import { usePageTitle } from "../utils/usePageTitle";
import ProductImage from "../components/ProductImage";
import "../static/OrderTracking.css";

const TRACKING_STEPS = [
    { key: "pending", label: "Order Placed", icon: Package },
    { key: "processing", label: "Processing", icon: Clock },
    { key: "shipped", label: "Shipped", icon: Truck },
    { key: "out_for_delivery", label: "Out for Delivery", icon: MapPin },
    { key: "delivered", label: "Delivered", icon: PackageCheck },
];

const STATUS_INDEX = {
    pending: 0,
    processing: 1,
    shipped: 2,
    out_for_delivery: 3,
    delivered: 4,
};

const formatDateTime = (iso) => {
    if (!iso) return "";
    try {
        return new Date(iso).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
        });
    } catch {
        return iso;
    }
};

const formatDateOnly = (iso) => {
    if (!iso) return "Pending estimate";
    try {
        return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
        });
    } catch {
        return iso;
    }
};

function OrderTracking() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { notifications, markOrderRead, refreshNotifications } = useNotifications();

    usePageTitle(id ? `Track Order #${id}` : "Track Orders");

    const [orders, setOrders] = useState([]);
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [lookupQuery, setLookupQuery] = useState("");
    const [lookupError, setLookupError] = useState("");
    const [loadError, setLoadError] = useState("");

    const fetchOrders = useCallback(
        async () => {
            try {
                const res = await authFetch(apiUrl("/api/orders/"));
                if (res.ok) {
                    setLoadError("");
                    const data = await res.json();
                    const list = Array.isArray(data) ? data : [];
                    setOrders(list);

                    const numericId = id && /^\d+$/.test(String(id)) ? String(id) : null;
                    if (numericId) {
                        const matched = list.find((o) => String(o.id) === numericId);
                        if (matched) {
                            setSelectedOrder(matched);
                        } else {
                            const detailRes = await authFetch(apiUrl(`/api/orders/${numericId}/`));
                            if (detailRes.ok) {
                                setSelectedOrder(await detailRes.json());
                            } else {
                                setSelectedOrder(list[0] || null);
                            }
                        }
                    } else {
                        setSelectedOrder((prev) => {
                            if (prev) {
                                return list.find((o) => o.id === prev.id) || list[0] || null;
                            }
                            return list[0] || null;
                        });
                    }
                } else {
                    setLoadError(
                        res.status === 401
                            ? "Your session expired. Please sign in again to view your orders."
                            : "Unable to load order tracking right now. Please try again."
                    );
                }
            } catch (err) {
                console.error("Failed to fetch orders:", err);
                setLoadError("Unable to reach the order tracking service right now.");
                showToast("Could not load orders right now.", "error");
            } finally {
                setLoading(false);
            }
        },
        [id, showToast]
    );

    useEffect(() => {
        const load = async () => {
            await fetchOrders();
        };
        load();
    }, [fetchOrders]);

    useEffect(() => {
        if (selectedOrder?.id) {
            const hasUnreadForOrder = notifications.some(
                (n) => !n.is_read && Number(n.order_id) === Number(selectedOrder.id)
            );
            if (hasUnreadForOrder) {
                markOrderRead(selectedOrder.id);
            }
        }
    }, [selectedOrder?.id, notifications, markOrderRead]);

    const handleTrackLookup = async (e) => {
        e.preventDefault();
        const q = lookupQuery.trim();
        setLookupError("");
        if (!q) {
            fetchOrders();
            return;
        }

        try {
            const res = await authFetch(apiUrl(`/api/orders/track/?q=${encodeURIComponent(q)}`));
            if (res.ok) {
                const order = await res.json();
                setSelectedOrder(order);
                navigate(`/orders/${order.id}`, { replace: true });
                showToast(`Showing tracking for Order #${order.id}.`, "info");
            } else {
                setLookupError(`No order found matching "${q}".`);
            }
        } catch {
            setLookupError("Unable to search orders right now.");
        }
    };

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await Promise.all([
                fetchOrders(),
                refreshNotifications({ announceNew: true }),
            ]);
            showToast("Order tracking status refreshed.", "info");
        } finally {
            setRefreshing(false);
        }
    };

    const handleCopyTracking = async (trackingNumber) => {
        if (!trackingNumber) return;
        try {
            await navigator.clipboard.writeText(trackingNumber);
            showToast(`Copied tracking number ${trackingNumber}.`, "success");
        } catch {
            showToast(`Tracking number: ${trackingNumber}`, "info");
        }
    };

    const handleSelectOrder = (order) => {
        setSelectedOrder(order);
        setLookupError("");
        navigate(`/orders/${order.id}`);
    };

    const activeStepIndex = selectedOrder
        ? STATUS_INDEX[selectedOrder.status] ?? 0
        : 0;
    const isCancelled = selectedOrder?.status === "cancelled";

    const orderNotifications = selectedOrder
        ? notifications.filter((n) => Number(n.order_id) === Number(selectedOrder.id))
        : [];

    return (
        <div className="orders-page-wrapper">
            <div className="page-breadcrumb-bar">
                <button type="button" onClick={() => navigate("/")} className="back-btn">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back to Shop</span>
                </button>

                <button
                    type="button"
                    onClick={handleRefresh}
                    className="btn btn-secondary btn-sm"
                    disabled={refreshing}
                >
                    <RefreshCw size={14} className={refreshing ? "spin-icon" : ""} aria-hidden="true" />
                    <span>{refreshing ? "Refreshing…" : "Refresh Status"}</span>
                </button>
            </div>

            <header className="orders-header">
                <div>
                    <p className="orders-eyebrow">LIVE ORDER TRACKING</p>
                    <h1>My Orders &amp; Shipments</h1>
                </div>

                <form onSubmit={handleTrackLookup} className="track-lookup-form" role="search">
                    <div className="track-lookup-input-wrap">
                        <Search size={16} aria-hidden="true" />
                        <input
                            type="search"
                            value={lookupQuery}
                            onChange={(e) => {
                                setLookupQuery(e.target.value);
                                setLookupError("");
                            }}
                            placeholder="Track by Order # or LK-code…"
                            className="track-lookup-input"
                            aria-label="Track by order ID or tracking number"
                        />
                    </div>
                    <button type="submit" className="btn btn-primary btn-sm">
                        Track Order
                    </button>
                </form>
            </header>

            {lookupError && (
                <div className="status-banner error orders-lookup-alert" role="alert">
                    <XCircle size={16} aria-hidden="true" />
                    <span>{lookupError}</span>
                </div>
            )}

            {loading ? (
                <div className="orders-loading-grid" aria-busy="true">
                    <div className="skeleton-box orders-skeleton-list" />
                    <div className="skeleton-box orders-skeleton-detail" />
                </div>
            ) : loadError && orders.length === 0 ? (
                <div className="empty-state-panel">
                    <div className="empty-state-icon">
                        <XCircle size={26} />
                    </div>
                    <h2>Could not load orders</h2>
                    <p>{loadError}</p>
                    <button type="button" onClick={handleRefresh} className="btn btn-primary">
                        Try Again
                    </button>
                </div>
            ) : orders.length === 0 && !selectedOrder ? (
                <div className="empty-state-panel">
                    <div className="empty-state-icon">
                        <ShoppingBag size={26} />
                    </div>
                    <h2>No orders yet</h2>
                    <p>When you place an order, live tracking updates and delivery notifications will appear here.</p>
                    <Link to="/" className="btn btn-primary">
                        Browse Collection
                    </Link>
                </div>
            ) : (
                <div className="orders-workspace-grid">
                    <aside className="orders-list-panel" aria-label="Order list">
                        <h2 className="orders-panel-heading">
                            Your Orders ({orders.length})
                        </h2>
                        <div className="orders-list-cards">
                            {orders.map((order) => {
                                const isActive = selectedOrder?.id === order.id;
                                return (
                                    <button
                                        key={order.id}
                                        type="button"
                                        onClick={() => handleSelectOrder(order)}
                                        className={`order-summary-item ${isActive ? "is-active" : ""}`}
                                    >
                                        <div className="order-summary-top">
                                            <strong>Order #{order.id}</strong>
                                            <span className={`order-status-pill status-${order.status}`}>
                                                {order.status_label}
                                            </span>
                                        </div>
                                        <div className="order-summary-meta">
                                            <span>{order.tracking_number || "Pending tracking"}</span>
                                            <span>₹{parseFloat(order.total_amount).toFixed(2)}</span>
                                        </div>
                                        <div className="order-summary-date">
                                            Placed {formatDateTime(order.created_at)}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </aside>

                    {selectedOrder && (
                        <section className="order-detail-panel" aria-label={`Tracking details for Order #${selectedOrder.id}`}>
                            <div className="order-detail-top-card">
                                <div className="order-detail-title-row">
                                    <div>
                                        <p className="order-detail-kicker">ORDER #{selectedOrder.id}</p>
                                        <h2>{selectedOrder.status_label}</h2>
                                    </div>
                                    <span className={`order-status-pill large status-${selectedOrder.status}`}>
                                        {selectedOrder.status_label}
                                    </span>
                                </div>

                                <div className="order-meta-strip">
                                    <div className="order-meta-cell">
                                        <span className="meta-label">Tracking Number</span>
                                        <div className="tracking-copy-row">
                                            <strong>{selectedOrder.tracking_number || "Assigning…"}</strong>
                                            {selectedOrder.tracking_number && (
                                                <button
                                                    type="button"
                                                    className="copy-tracking-btn"
                                                    onClick={() => handleCopyTracking(selectedOrder.tracking_number)}
                                                    aria-label="Copy tracking number"
                                                    title="Copy tracking number"
                                                >
                                                    <Copy size={13} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="order-meta-cell">
                                        <span className="meta-label">Carrier</span>
                                        <strong>{selectedOrder.carrier || "LoyalKart Express"}</strong>
                                    </div>

                                    <div className="order-meta-cell">
                                        <span className="meta-label">Estimated Delivery</span>
                                        <strong>
                                            {isCancelled
                                                ? "Cancelled"
                                                : formatDateOnly(selectedOrder.estimated_delivery)}
                                        </strong>
                                    </div>

                                    <div className="order-meta-cell">
                                        <span className="meta-label">Total</span>
                                        <strong>₹{parseFloat(selectedOrder.total_amount).toFixed(2)}</strong>
                                    </div>
                                </div>

                                {isCancelled ? (
                                    <div className="status-banner error order-cancelled-banner">
                                        <XCircle size={18} aria-hidden="true" />
                                        <span>This order was cancelled. Contact support@loyalkart.com if you have questions.</span>
                                    </div>
                                ) : (
                                    <div className="order-stepper" aria-label="Delivery progress">
                                        {TRACKING_STEPS.map((step, idx) => {
                                            const StepIcon = step.icon;
                                            const completed = idx < activeStepIndex || (idx === 4 && activeStepIndex === 4);
                                            const current = idx === activeStepIndex && idx < 4;
                                            return (
                                                <div
                                                    key={step.key}
                                                    className={`stepper-node ${completed ? "is-completed" : ""} ${current ? "is-current" : ""}`}
                                                >
                                                    <div className="stepper-icon-circle">
                                                        {completed ? (
                                                            <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                                                        ) : (
                                                            <StepIcon size={16} aria-hidden="true" />
                                                        )}
                                                    </div>
                                                    <span className="stepper-label">{step.label}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {orderNotifications.length > 0 && (
                                <div className="order-alerts-card">
                                    <div className="order-section-head">
                                        <Bell size={16} aria-hidden="true" />
                                        <h3>Status Notifications for Order #{selectedOrder.id}</h3>
                                    </div>
                                    <ul className="order-alerts-list">
                                        {orderNotifications.slice(0, 5).map((notif) => (
                                            <li key={notif.id} className="order-alert-row">
                                                <CheckCircle2 size={15} aria-hidden="true" />
                                                <div>
                                                    <strong>{notif.title}</strong>
                                                    <p>{notif.message}</p>
                                                    <span>{formatDateTime(notif.created_at)}</span>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <div className="order-bottom-split">
                                <div className="order-timeline-card">
                                    <h3>Shipment Timeline</h3>
                                    {selectedOrder.status_history && selectedOrder.status_history.length > 0 ? (
                                        <ol className="timeline-list">
                                            {[...selectedOrder.status_history].reverse().map((event, idx) => (
                                                <li key={event.id || idx} className={`timeline-item ${idx === 0 ? "is-latest" : ""}`}>
                                                    <div className="timeline-dot" aria-hidden="true" />
                                                    <div className="timeline-body">
                                                        <div className="timeline-head">
                                                            <strong>{event.status_label}</strong>
                                                            <span>{formatDateTime(event.created_at)}</span>
                                                        </div>
                                                        {event.note && <p className="timeline-note">{event.note}</p>}
                                                        {event.location && (
                                                            <p className="timeline-location">
                                                                <MapPin size={12} aria-hidden="true" />
                                                                <span>{event.location}</span>
                                                            </p>
                                                        )}
                                                    </div>
                                                </li>
                                            ))}
                                        </ol>
                                    ) : (
                                        <p className="orders-muted-note">Order confirmed and awaiting carrier scan.</p>
                                    )}
                                </div>

                                <div className="order-items-shipping-card">
                                    <h3>Items in Shipment</h3>
                                    <div className="order-items-list">
                                        {selectedOrder.items?.map((item) => (
                                            <Link
                                                key={item.id}
                                                to={`/products/${item.product}`}
                                                className="order-item-mini-row"
                                            >
                                                <div className="order-item-mini-img">
                                                    <ProductImage
                                                        src={item.product_image}
                                                        alt={item.product_name}
                                                    />
                                                </div>
                                                <div className="order-item-mini-info">
                                                    <strong>{item.product_name}</strong>
                                                    <span>
                                                        Qty {item.quantity} &times; ₹{parseFloat(item.price).toFixed(2)}
                                                    </span>
                                                </div>
                                                <span className="order-item-mini-total">
                                                    ₹{parseFloat(item.subtotal).toFixed(2)}
                                                </span>
                                            </Link>
                                        ))}
                                    </div>

                                    <hr className="order-card-divider" />

                                    <h3>Delivery Details</h3>
                                    <div className="order-shipping-summary">
                                        <p><strong>{selectedOrder.shipping_name || "Customer"}</strong></p>
                                        <p>{selectedOrder.shipping_address || "Standard address"}</p>
                                        {selectedOrder.phone_number && <p>{selectedOrder.phone_number}</p>}
                                        <p className="order-payment-tag">
                                            Payment: {selectedOrder.payment_method === "credit" ? "Online Card Payment" : "Cash on Delivery"}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </section>
                    )}
                </div>
            )}
        </div>
    );
}

export default OrderTracking;

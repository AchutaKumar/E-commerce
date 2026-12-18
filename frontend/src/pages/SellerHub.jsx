import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
    AlertCircle,
    ArrowLeft,
    BellRing,
    CheckCircle2,
    IndianRupee,
    Edit3,
    ExternalLink,
    Package,
    PlusSquare,
    Search,
    ShoppingBag,
    Store,
    Trash2,
    Truck,
    UploadCloud,
    X,
} from "lucide-react";
import { authFetch, isSellerOnlyUser } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { useNotifications } from "../context/NotificationContext";
import { usePageTitle } from "../utils/usePageTitle";
import ProductImage from "../components/ProductImage";
import "../static/SellerHub.css";

const FILTER_STATUS_OPTIONS = [
    { value: "pending", label: "Order Placed" },
    { value: "processing", label: "Processing" },
    { value: "shipped", label: "Shipped" },
    { value: "out_for_delivery", label: "Out for Delivery" },
    { value: "delivered", label: "Delivered" },
    { value: "cancelled", label: "Cancelled" },
];

const SELLER_STATUS_OPTIONS = [
    { value: "pending", label: "Order Placed" },
    { value: "processing", label: "Processing" },
    { value: "shipped", label: "Shipped" },
];

const LOCKED_SELLER_STATUSES = new Set(["shipped", "out_for_delivery", "delivered", "cancelled"]);

const EMPTY_PRODUCT_FORM = {
    name: "",
    price: "",
    stock: "10",
    description: "",
    category: "",
};

function SellerHub() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showToast } = useToast();
    const { refreshNotifications } = useNotifications();
    const isSellerOnly = isSellerOnlyUser();

    usePageTitle("Seller Hub — LoyalKart");

    const tabParam = searchParams.get("tab");
    const activeTab = ["products", "upload", "orders"].includes(tabParam) ? tabParam : "products";
    const setActiveTab = (tab) => {
        setSearchParams(tab === "products" ? {} : { tab });
    };
    const [loading, setLoading] = useState(true);
    const [storeName, setStoreName] = useState("");
    const [storeDraft, setStoreDraft] = useState("");
    const [savingStore, setSavingStore] = useState(false);

    const [stats, setStats] = useState({
        total_products: 0,
        total_orders: 0,
        active_orders: 0,
        total_revenue: "0.00",
    });

    const [products, setProducts] = useState([]);
    const [adminNotices, setAdminNotices] = useState([]);
    const [productSearch, setProductSearch] = useState("");

    const [orders, setOrders] = useState([]);
    const [orderStatusFilter, setOrderStatusFilter] = useState("all");
    const [orderSearch, setOrderSearch] = useState("");
    const [orderDrafts, setOrderDrafts] = useState({});
    const [savingOrderId, setSavingOrderId] = useState(null);

    const [categories, setCategories] = useState([]);
    const [uploadForm, setUploadForm] = useState(EMPTY_PRODUCT_FORM);
    const [uploadImage, setUploadImage] = useState(null);
    const [uploadPreview, setUploadPreview] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadMsg, setUploadMsg] = useState({ text: "", type: "" });

    const [editingProduct, setEditingProduct] = useState(null);
    const [editForm, setEditForm] = useState(EMPTY_PRODUCT_FORM);
    const [editImage, setEditImage] = useState(null);
    const [editPreview, setEditPreview] = useState(null);
    const [savingEdit, setSavingEdit] = useState(false);
    const [editError, setEditError] = useState("");
    const [stockUpdatingId, setStockUpdatingId] = useState(null);

    const fetchCategories = useCallback(async () => {
        try {
            const res = await fetch(apiUrl("/api/category/"));
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) setCategories(data);
            }
        } catch (err) {
            console.error("Failed to fetch categories:", err);
        }
    }, []);

    const fetchSellerProducts = useCallback(async () => {
        try {
            const res = await authFetch(apiUrl("/api/seller/products/"));
            if (res.ok) {
                const data = await res.json();
                setStoreName(data.store_name || "");
                setStoreDraft(data.store_name || "");
                setStats(
                    data.stats || {
                        total_products: 0,
                        total_orders: 0,
                        active_orders: 0,
                        total_revenue: "0.00",
                    }
                );
                setProducts(Array.isArray(data.products) ? data.products : []);
                setAdminNotices(Array.isArray(data.admin_notices) ? data.admin_notices : []);
            }
        } catch (err) {
            console.error("Failed to load seller products:", err);
            showToast("Could not load seller products.", "error");
        }
    }, [showToast]);

    const fetchSellerOrders = useCallback(async () => {
        try {
            const params = new URLSearchParams();
            if (orderStatusFilter !== "all") params.set("status", orderStatusFilter);
            if (orderSearch.trim()) params.set("q", orderSearch.trim());
            const query = params.toString();
            const res = await authFetch(apiUrl(`/api/seller/orders/${query ? `?${query}` : ""}`));
            if (res.ok) {
                const data = await res.json();
                const list = Array.isArray(data) ? data : [];
                setOrders(list);
                setOrderDrafts((prev) => {
                    const next = { ...prev };
                    list.forEach((order) => {
                        if (!next[order.id]) {
                            next[order.id] = {
                                status: order.status,
                                carrier: order.carrier || "LoyalKart Express",
                                location: "",
                                note: "",
                            };
                        }
                    });
                    return next;
                });
            }
        } catch (err) {
            console.error("Failed to load seller orders:", err);
            showToast("Could not load seller orders.", "error");
        }
    }, [orderStatusFilter, orderSearch, showToast]);

    useEffect(() => {
        const load = async () => {
            await Promise.all([fetchCategories(), fetchSellerProducts(), fetchSellerOrders()]);
            setLoading(false);
        };
        load();
    }, [fetchCategories, fetchSellerProducts, fetchSellerOrders]);

    useEffect(() => {
        return () => {
            if (uploadPreview) URL.revokeObjectURL(uploadPreview);
        };
    }, [uploadPreview]);

    useEffect(() => {
        return () => {
            if (editPreview) URL.revokeObjectURL(editPreview);
        };
    }, [editPreview]);

    useEffect(() => {
        if (!editingProduct) return;
        const onKeyDown = (e) => {
            if (e.key === "Escape") setEditingProduct(null);
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [editingProduct]);

    const handleSaveStoreName = async (e) => {
        e.preventDefault();
        const trimmed = storeDraft.trim();
        if (!trimmed) {
            showToast("Enter a store name first.", "error");
            return;
        }
        setSavingStore(true);
        try {
            const res = await authFetch(apiUrl("/api/profile/"), {
                method: "PUT",
                body: JSON.stringify({ store_name: trimmed }),
            });
            if (res.ok) {
                const updated = await res.json();
                setStoreName(updated.store_name || trimmed);
                showToast("Store name updated.", "success");
            } else {
                showToast("Could not update store name.", "error");
            }
        } catch {
            showToast("Network error while saving store name.", "error");
        } finally {
            setSavingStore(false);
        }
    };

    const assignUploadFile = (file) => {
        if (!file) return;
        if (uploadPreview) URL.revokeObjectURL(uploadPreview);
        setUploadImage(file);
        setUploadPreview(URL.createObjectURL(file));
    };

    const clearUploadImage = () => {
        if (uploadPreview) URL.revokeObjectURL(uploadPreview);
        setUploadImage(null);
        setUploadPreview(null);
    };

    const handleUploadSubmit = async (e) => {
        e.preventDefault();
        setUploadMsg({ text: "", type: "" });

        if (!uploadForm.category) {
            setUploadMsg({ text: "Please select a category.", type: "error" });
            return;
        }
        const numericPrice = parseFloat(uploadForm.price);
        if (Number.isNaN(numericPrice) || numericPrice <= 0) {
            setUploadMsg({ text: "Price must be a positive number.", type: "error" });
            return;
        }
        const parsedStock = parseInt(uploadForm.stock, 10);
        if (Number.isNaN(parsedStock) || parsedStock < 0) {
            setUploadMsg({ text: "Stock must be 0 or greater.", type: "error" });
            return;
        }

        setUploading(true);
        try {
            const formData = new FormData();
            formData.append("name", uploadForm.name);
            formData.append("price", uploadForm.price);
            formData.append("stock", String(parsedStock));
            formData.append("description", uploadForm.description);
            formData.append("category", uploadForm.category);
            if (uploadImage) {
                formData.append("image", uploadImage);
            }

            const res = await authFetch(apiUrl("/api/seller/products/"), {
                method: "POST",
                body: formData,
            });
            const data = await res.json();
            if (res.ok) {
                showToast(`Published "${data.name}" to LoyalKart!`, "success");
                setUploadForm(EMPTY_PRODUCT_FORM);
                clearUploadImage();
                setUploadMsg({ text: `"${data.name}" is now live in the store.`, type: "success" });
                await fetchSellerProducts();
                setActiveTab("products");
            } else {
                setUploadMsg({ text: data.error || "Failed to upload product.", type: "error" });
            }
        } catch {
            setUploadMsg({ text: "Network error while uploading product.", type: "error" });
        } finally {
            setUploading(false);
        }
    };

    const openEditModal = (product) => {
        if (editPreview) URL.revokeObjectURL(editPreview);
        setEditImage(null);
        setEditPreview(null);
        setEditError("");
        setEditingProduct(product);
        setEditForm({
            name: product.name || "",
            price: product.price || "",
            stock: String(product.stock ?? 0),
            description: product.description || "",
            category: product.category?.id ? String(product.category.id) : "",
        });
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (!editingProduct) return;
        setEditError("");

        const numericPrice = parseFloat(editForm.price);
        if (Number.isNaN(numericPrice) || numericPrice <= 0) {
            setEditError("Price must be a positive number.");
            return;
        }
        const parsedStock = parseInt(editForm.stock, 10);
        if (Number.isNaN(parsedStock) || parsedStock < 0) {
            setEditError("Stock must be 0 or greater.");
            return;
        }

        setSavingEdit(true);
        try {
            const formData = new FormData();
            formData.append("name", editForm.name);
            formData.append("price", editForm.price);
            formData.append("stock", String(parsedStock));
            formData.append("description", editForm.description);
            if (editForm.category) {
                formData.append("category", editForm.category);
            }
            if (editImage) {
                formData.append("image", editImage);
            }

            const res = await authFetch(apiUrl(`/api/seller/products/${editingProduct.id}/`), {
                method: "PATCH",
                body: formData,
            });
            const data = await res.json();
            if (res.ok) {
                setProducts((prev) => prev.map((p) => (p.id === editingProduct.id ? data : p)));
                showToast(`Updated "${data.name}".`, "success");
                setEditingProduct(null);
                await fetchSellerOrders();
            } else {
                setEditError(data.error || "Could not update product details.");
            }
        } catch {
            setEditError("Network error while updating product.");
        } finally {
            setSavingEdit(false);
        }
    };

    const dismissAdminNotice = async (noticeId) => {
        try {
            const res = await authFetch(apiUrl("/api/seller/notifications/read/"), {
                method: "POST",
                body: JSON.stringify({ notice_id: noticeId }),
            });
            if (res.ok) {
                setAdminNotices((prev) => prev.filter((n) => n.id !== noticeId));
            }
        } catch {
            showToast("Could not dismiss notice.", "error");
        }
    };

    const handleDeleteProduct = async (product) => {
        try {
            const res = await authFetch(apiUrl(`/api/seller/products/${product.id}/`), {
                method: "DELETE",
            });
            if (res.status === 204) {
                showToast(`Removed "${product.name}".`, "info");
                await fetchSellerProducts();
            } else {
                const err = await res.json();
                showToast(err.error || "Could not delete product.", "error", 4500);
            }
        } catch {
            showToast("Network error while deleting product.", "error");
        }
    };

    const handleQuickStock = async (product, delta) => {
        const current = typeof product.stock === "number" ? product.stock : Number(product.stock ?? 0);
        const nextStock = Math.max(0, current + delta);
        if (nextStock === current) return;

        setStockUpdatingId(product.id);
        try {
            const res = await authFetch(apiUrl(`/api/seller/products/${product.id}/`), {
                method: "PATCH",
                body: JSON.stringify({ stock: nextStock }),
            });
            const data = await res.json();
            if (res.ok) {
                setProducts((prev) => prev.map((p) => (p.id === product.id ? data : p)));
                showToast(`Updated "${product.name}" stock to ${data.stock}.`, "success");
            } else {
                showToast(data.error || "Could not update stock.", "error");
            }
        } catch {
            showToast("Network error while updating stock.", "error");
        } finally {
            setStockUpdatingId(null);
        }
    };

    const updateOrderDraft = (orderId, field, value) => {
        setOrderDrafts((prev) => ({
            ...prev,
            [orderId]: {
                ...(prev[orderId] || {}),
                [field]: value,
            },
        }));
    };

    const handleUpdateOrderStatus = async (order) => {
        const draft = orderDrafts[order.id] || { status: order.status };
        setSavingOrderId(order.id);
        try {
            const res = await authFetch(apiUrl(`/api/seller/orders/${order.id}/status/`), {
                method: "POST",
                body: JSON.stringify({
                    status: draft.status,
                    carrier: draft.carrier,
                    location: draft.location,
                    note: draft.note,
                }),
            });
            const data = await res.json();
            if (res.ok) {
                setOrders((prev) => prev.map((o) => (o.id === order.id ? data : o)));
                setOrderDrafts((prev) => ({
                    ...prev,
                    [order.id]: {
                        status: data.status,
                        carrier: data.carrier || "LoyalKart Express",
                        location: "",
                        note: "",
                    },
                }));
                showToast(
                    `Order #${order.id} updated to "${data.status_label}" and buyer notified.`,
                    "success"
                );
                await Promise.all([fetchSellerProducts(), refreshNotifications({ announceNew: false })]);
            } else {
                showToast(data.error || "Failed to update order status.", "error");
            }
        } catch {
            showToast("Network error while updating order.", "error");
        } finally {
            setSavingOrderId(null);
        }
    };

    const filteredProducts = products.filter((p) => {
        const q = productSearch.trim().toLowerCase();
        if (!q) return true;
        return (
            p.name.toLowerCase().includes(q) ||
            (p.description || "").toLowerCase().includes(q) ||
            (p.category?.name || "").toLowerCase().includes(q)
        );
    });

    return (
        <div className="seller-hub-wrapper">
            <div className="seller-hub-container">
                <div className="page-breadcrumb-bar">
                    {isSellerOnly ? (
                        <Link to="/profile" className="back-btn">
                            <Store size={15} aria-hidden="true" />
                            <span>Seller Account Settings</span>
                        </Link>
                    ) : (
                        <button type="button" onClick={() => navigate("/")} className="back-btn">
                            <ArrowLeft size={16} aria-hidden="true" />
                            <span>Back to Shop</span>
                        </button>
                    )}

                    <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setActiveTab("upload")}
                    >
                        <PlusSquare size={15} aria-hidden="true" />
                        <span>Upload Product</span>
                    </button>
                </div>

                <header className="seller-hub-header">
                    <div>
                        <p className="seller-hub-kicker">MARKETPLACE SELLER CENTER</p>
                        <h1>{storeName || "Your Seller Hub"}</h1>
                        <p>Upload products, edit listing details, and fulfill orders from your buyers.</p>
                    </div>

                    <form onSubmit={handleSaveStoreName} className="seller-store-form">
                        <div className="track-lookup-input-wrap">
                            <Store size={15} aria-hidden="true" />
                            <input
                                type="text"
                                value={storeDraft}
                                onChange={(e) => setStoreDraft(e.target.value)}
                                placeholder="Set public store name…"
                                className="track-lookup-input"
                                aria-label="Public store name"
                                maxLength={120}
                            />
                        </div>
                        <button type="submit" className="btn btn-secondary btn-sm" disabled={savingStore}>
                            {savingStore ? "Saving…" : "Save Store"}
                        </button>
                    </form>
                </header>

                <section className="seller-kpi-grid" aria-label="Seller summary">
                    <div className="seller-kpi-card">
                        <div className="seller-kpi-icon">
                            <Package size={18} aria-hidden="true" />
                        </div>
                        <div>
                            <span>Listed Products</span>
                            <strong>{stats.total_products}</strong>
                        </div>
                    </div>
                    <div className="seller-kpi-card">
                        <div className="seller-kpi-icon">
                            <ShoppingBag size={18} aria-hidden="true" />
                        </div>
                        <div>
                            <span>Buyer Orders</span>
                            <strong>{stats.total_orders}</strong>
                        </div>
                    </div>
                    <div className="seller-kpi-card">
                        <div className="seller-kpi-icon">
                            <Truck size={18} aria-hidden="true" />
                        </div>
                        <div>
                            <span>Active Shipments</span>
                            <strong>{stats.active_orders}</strong>
                        </div>
                    </div>
                    <div className="seller-kpi-card">
                        <div className="seller-kpi-icon">
                            <IndianRupee size={18} aria-hidden="true" />
                        </div>
                        <div>
                            <span>Seller Sales</span>
                            <strong>₹{parseFloat(stats.total_revenue || 0).toFixed(2)}</strong>
                        </div>
                    </div>
                </section>

                {adminNotices.length > 0 && (
                    <div
                        role="status"
                        style={{
                            marginBottom: 20,
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                        }}
                    >
                        {adminNotices.map((notice) => (
                            <div
                                key={notice.id}
                                className="status-banner error"
                                style={{
                                    justifyContent: "space-between",
                                    alignItems: "flex-start",
                                    flexWrap: "wrap",
                                    gap: 12,
                                }}
                            >
                                <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flex: 1 }}>
                                    <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                                    <div>
                                        <strong>Product Removed by Store Admin: {notice.product_name}</strong>
                                        <div style={{ marginTop: 3 }}>
                                            Reason: {notice.reason}
                                        </div>
                                        <small style={{ opacity: 0.85 }}>
                                            Removed by {notice.deleted_by || "Store Admin"} · {new Date(notice.created_at).toLocaleString()}
                                        </small>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => dismissAdminNotice(notice.id)}
                                >
                                    Dismiss
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <div className="seller-tabs" role="tablist" aria-label="Seller sections">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "products"}
                        className={`seller-tab-btn ${activeTab === "products" ? "is-active" : ""}`}
                        onClick={() => setActiveTab("products")}
                    >
                        <Package size={15} aria-hidden="true" />
                        <span>My Products ({products.length})</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "upload"}
                        className={`seller-tab-btn ${activeTab === "upload" ? "is-active" : ""}`}
                        onClick={() => setActiveTab("upload")}
                    >
                        <PlusSquare size={15} aria-hidden="true" />
                        <span>Upload Product</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "orders"}
                        className={`seller-tab-btn ${activeTab === "orders" ? "is-active" : ""}`}
                        onClick={() => setActiveTab("orders")}
                    >
                        <Truck size={15} aria-hidden="true" />
                        <span>Customer Orders ({orders.length})</span>
                    </button>
                </div>

                {loading ? (
                    <div className="seller-skeleton-list">
                        <div className="skeleton-box seller-skeleton-card" />
                        <div className="skeleton-box seller-skeleton-card" />
                    </div>
                ) : activeTab === "products" ? (
                    <section className="seller-panel-section" aria-label="Your listed products">
                        <div className="seller-toolbar">
                            <div className="track-lookup-input-wrap seller-search-wrap">
                                <Search size={15} aria-hidden="true" />
                                <input
                                    type="search"
                                    value={productSearch}
                                    onChange={(e) => setProductSearch(e.target.value)}
                                    placeholder="Search your products…"
                                    className="track-lookup-input"
                                />
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => setActiveTab("upload")}
                            >
                                <PlusSquare size={15} aria-hidden="true" />
                                <span>Add New Listing</span>
                            </button>
                        </div>

                        {filteredProducts.length === 0 ? (
                            <div className="empty-state-panel">
                                <div className="empty-state-icon">
                                    <Store size={26} />
                                </div>
                                <h2>No seller products yet</h2>
                                <p>Upload your first product so shoppers can browse and buy directly from your store.</p>
                                <button
                                    type="button"
                                    className="btn btn-primary"
                                    onClick={() => setActiveTab("upload")}
                                >
                                    Upload First Product
                                </button>
                            </div>
                        ) : (
                            <div className="seller-products-grid">
                                {filteredProducts.map((product) => (
                                    <article key={product.id} className="seller-product-card">
                                        <div className="seller-product-media">
                                            <ProductImage src={product.image} alt={product.name} className="seller-product-img" />
                                            <span className="seller-product-cat">
                                                {product.category?.name || "General"}
                                            </span>
                                        </div>

                                        <div className="seller-product-body">
                                            <div className="seller-product-head">
                                                <h3>{product.name}</h3>
                                                <strong>₹{parseFloat(product.price).toFixed(2)}</strong>
                                            </div>
                                            <p className="seller-product-desc">
                                                {product.description || "No description provided yet."}
                                            </p>

                                            <div className="seller-stock-row">
                                                <span
                                                    className={`seller-stock-pill ${
                                                        (product.stock ?? 0) === 0
                                                            ? "is-oos"
                                                            : (product.stock ?? 0) <= 5
                                                                ? "is-low"
                                                                : ""
                                                    }`}
                                                >
                                                    {(product.stock ?? 0) === 0
                                                        ? "Out of stock"
                                                        : `Stock: ${product.stock}`}
                                                </span>
                                                <div className="seller-stock-stepper" role="group" aria-label={`Adjust stock for ${product.name}`}>
                                                    <button
                                                        type="button"
                                                        className="seller-stock-btn"
                                                        disabled={stockUpdatingId === product.id || (product.stock ?? 0) <= 0}
                                                        onClick={() => handleQuickStock(product, -1)}
                                                        aria-label={`Decrease stock for ${product.name}`}
                                                    >
                                                        −
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="seller-stock-btn"
                                                        disabled={stockUpdatingId === product.id}
                                                        onClick={() => handleQuickStock(product, 1)}
                                                        aria-label={`Increase stock for ${product.name}`}
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="seller-product-actions">
                                                <button
                                                    type="button"
                                                    className="btn btn-primary btn-sm"
                                                    onClick={() => openEditModal(product)}
                                                >
                                                    <Edit3 size={14} aria-hidden="true" />
                                                    <span>Edit Details</span>
                                                </button>
                                                {!isSellerOnly && (
                                                    <Link
                                                        to={`/products/${product.id}`}
                                                        className="btn btn-secondary btn-sm"
                                                    >
                                                        <ExternalLink size={14} aria-hidden="true" />
                                                        <span>View</span>
                                                    </Link>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-sm seller-delete-btn"
                                                    onClick={() => handleDeleteProduct(product)}
                                                    aria-label={`Delete ${product.name}`}
                                                >
                                                    <Trash2 size={14} aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                ) : activeTab === "upload" ? (
                    <section className="seller-upload-card" aria-label="Upload new product">
                        <div className="seller-upload-head">
                            <h2>Upload New Product</h2>
                            <p>Publish an item under your seller profile so buyers can add it to bag and purchase it.</p>
                        </div>

                        <form onSubmit={handleUploadSubmit} className="seller-upload-grid">
                            <div className="seller-upload-fields">
                                <div className="field-group">
                                    <label htmlFor="seller-prod-name" className="field-label">Product Title</label>
                                    <input
                                        id="seller-prod-name"
                                        type="text"
                                        required
                                        value={uploadForm.name}
                                        onChange={(e) => setUploadForm((prev) => ({ ...prev, name: e.target.value }))}
                                        placeholder="e.g. Merino Travel Hoodie"
                                        className="field-input"
                                    />
                                </div>

                                <div className="seller-three-col">
                                    <div className="field-group">
                                        <label htmlFor="seller-prod-price" className="field-label">Price (₹)</label>
                                        <input
                                            id="seller-prod-price"
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            required
                                            value={uploadForm.price}
                                            onChange={(e) => setUploadForm((prev) => ({ ...prev, price: e.target.value }))}
                                            placeholder="0.00"
                                            className="field-input"
                                        />
                                    </div>

                                    <div className="field-group">
                                        <label htmlFor="seller-prod-stock" className="field-label">Stock Qty</label>
                                        <input
                                            id="seller-prod-stock"
                                            type="number"
                                            step="1"
                                            min="0"
                                            required
                                            value={uploadForm.stock}
                                            onChange={(e) => setUploadForm((prev) => ({ ...prev, stock: e.target.value }))}
                                            placeholder="10"
                                            className="field-input"
                                        />
                                    </div>

                                    <div className="field-group">
                                        <label htmlFor="seller-prod-category" className="field-label">Category</label>
                                        <select
                                            id="seller-prod-category"
                                            required
                                            value={uploadForm.category}
                                            onChange={(e) => setUploadForm((prev) => ({ ...prev, category: e.target.value }))}
                                            className="field-select"
                                        >
                                            <option value="">Select category…</option>
                                            {categories.map((cat) => (
                                                <option key={cat.id} value={cat.id}>
                                                    {cat.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="field-group">
                                    <label htmlFor="seller-prod-desc" className="field-label">Description</label>
                                    <textarea
                                        id="seller-prod-desc"
                                        rows={4}
                                        value={uploadForm.description}
                                        onChange={(e) => setUploadForm((prev) => ({ ...prev, description: e.target.value }))}
                                        placeholder="Describe materials, sizing, specifications, and warranty…"
                                        className="field-textarea"
                                    />
                                </div>
                            </div>

                            <div className="seller-upload-media-col">
                                <span className="field-label">Product Image (Optional)</span>
                                {!uploadPreview ? (
                                    <div
                                        className={`upload-dropzone ${isDragging ? "dragging" : ""}`}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            setIsDragging(true);
                                        }}
                                        onDragLeave={(e) => {
                                            e.preventDefault();
                                            setIsDragging(false);
                                        }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            setIsDragging(false);
                                            const dropped = e.dataTransfer.files[0];
                                            if (dropped && dropped.type.startsWith("image/")) {
                                                assignUploadFile(dropped);
                                            }
                                        }}
                                    >
                                        <input
                                            id="seller-upload-image"
                                            type="file"
                                            accept="image/*"
                                            className="file-input-hidden"
                                            onChange={(e) => assignUploadFile(e.target.files[0])}
                                        />
                                        <label htmlFor="seller-upload-image" className="dropzone-label">
                                            <UploadCloud size={26} aria-hidden="true" />
                                            <span><strong>Click to upload</strong> or drag and drop</span>
                                            <span className="dropzone-hint">PNG, JPG, WebP up to 10 MB</span>
                                        </label>
                                    </div>
                                ) : (
                                    <div className="preview-box">
                                        <img src={uploadPreview} alt="Upload preview" className="image-preview" />
                                        <button
                                            type="button"
                                            className="remove-image-btn"
                                            onClick={clearUploadImage}
                                            aria-label="Remove image"
                                        >
                                            <X size={16} />
                                        </button>
                                    </div>
                                )}

                                {uploadMsg.text && (
                                    <div className={`status-banner ${uploadMsg.type}`} role="alert">
                                        {uploadMsg.type === "success" ? (
                                            <CheckCircle2 size={16} aria-hidden="true" />
                                        ) : (
                                            <AlertCircle size={16} aria-hidden="true" />
                                        )}
                                        <span>{uploadMsg.text}</span>
                                    </div>
                                )}

                                <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={uploading}>
                                    <PlusSquare size={16} aria-hidden="true" />
                                    <span>{uploading ? "Publishing…" : "Publish Product"}</span>
                                </button>
                            </div>
                        </form>
                    </section>
                ) : (
                    <section className="seller-panel-section" aria-label="Orders containing your products">
                        <div className="seller-toolbar">
                            <div className="track-lookup-input-wrap seller-search-wrap">
                                <Search size={15} aria-hidden="true" />
                                <input
                                    type="search"
                                    value={orderSearch}
                                    onChange={(e) => setOrderSearch(e.target.value)}
                                    placeholder="Search Order #, LK-code, buyer, product…"
                                    className="track-lookup-input"
                                />
                            </div>

                            <select
                                value={orderStatusFilter}
                                onChange={(e) => setOrderStatusFilter(e.target.value)}
                                className="field-select admin-filter-select"
                                aria-label="Filter seller orders by status"
                            >
                                <option value="all">All Statuses</option>
                                {FILTER_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {orders.length === 0 ? (
                            <div className="empty-state-panel">
                                <div className="empty-state-icon">
                                    <Truck size={26} />
                                </div>
                                <h2>No buyer orders yet</h2>
                                <p>When a shopper purchases one of your uploaded products, their order will appear here so you can update shipment status.</p>
                            </div>
                        ) : (
                            <div className="admin-orders-list">
                                {orders.map((order) => {
                                    const draft = orderDrafts[order.id] || {
                                        status: order.status,
                                        carrier: order.carrier || "LoyalKart Express",
                                        location: "",
                                        note: "",
                                    };
                                    const sellerItems = order.seller_items || order.items || [];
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
                                                        Buyer: <strong>{order.shipping_name || order.customer_username}</strong>{" "}
                                                        &middot; Tracking: <strong>{order.tracking_number || "Assigning"}</strong>{" "}
                                                        &middot; Your Subtotal:{" "}
                                                        <strong>₹{parseFloat(order.seller_subtotal || order.total_amount).toFixed(2)}</strong>
                                                    </p>
                                                    {order.shipping_address && (
                                                        <p className="seller-order-address">
                                                            Ship to: {order.shipping_address}
                                                            {order.phone_number ? ` · ${order.phone_number}` : ""}
                                                        </p>
                                                    )}
                                                </div>

                                                {!isSellerOnly && (
                                                    <Link to={`/orders/${order.id}`} className="btn btn-secondary btn-sm">
                                                        <Truck size={14} aria-hidden="true" />
                                                        <span>View Tracking</span>
                                                    </Link>
                                                )}
                                            </div>

                                            <div className="seller-order-items-box">
                                                {sellerItems.map((item) => (
                                                    <div key={item.id} className="seller-order-item-row">
                                                        <span>
                                                            <strong>{item.quantity}×</strong> {item.product_name}
                                                        </span>
                                                        <span>₹{parseFloat(item.subtotal || item.price).toFixed(2)}</span>
                                                    </div>
                                                ))}
                                            </div>

                                            {LOCKED_SELLER_STATUSES.has(order.status) ? (
                                                <div className="seller-order-locked-notice">
                                                    <Truck size={15} aria-hidden="true" />
                                                    <span>
                                                        Status is now <strong>{order.status_label}</strong>. Once shipped, seller fulfillment is complete and further status updates are handled by the courier/admin.
                                                    </span>
                                                </div>
                                            ) : (
                                                <div className="admin-order-controls">
                                                    <div className="field-group">
                                                        <label className="field-label" htmlFor={`seller-status-${order.id}`}>
                                                            Order Status (Up to Shipped)
                                                        </label>
                                                        <select
                                                            id={`seller-status-${order.id}`}
                                                            value={
                                                                SELLER_STATUS_OPTIONS.some((o) => o.value === draft.status)
                                                                    ? draft.status
                                                                    : "shipped"
                                                            }
                                                            onChange={(e) => updateOrderDraft(order.id, "status", e.target.value)}
                                                            className="field-select"
                                                        >
                                                            {SELLER_STATUS_OPTIONS.map((opt) => (
                                                                <option key={opt.value} value={opt.value}>
                                                                    {opt.label}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </div>

                                                    <div className="field-group">
                                                        <label className="field-label" htmlFor={`seller-carrier-${order.id}`}>
                                                            Carrier
                                                        </label>
                                                        <input
                                                            id={`seller-carrier-${order.id}`}
                                                            type="text"
                                                            value={draft.carrier}
                                                            onChange={(e) => updateOrderDraft(order.id, "carrier", e.target.value)}
                                                            placeholder="LoyalKart Express"
                                                            className="field-input"
                                                        />
                                                    </div>

                                                    <div className="field-group">
                                                        <label className="field-label" htmlFor={`seller-location-${order.id}`}>
                                                            Location (Optional)
                                                        </label>
                                                        <input
                                                            id={`seller-location-${order.id}`}
                                                            type="text"
                                                            value={draft.location}
                                                            onChange={(e) => updateOrderDraft(order.id, "location", e.target.value)}
                                                            placeholder="e.g. Dallas Hub"
                                                            className="field-input"
                                                        />
                                                    </div>

                                                    <div className="field-group">
                                                        <label className="field-label" htmlFor={`seller-note-${order.id}`}>
                                                            Buyer Update Note
                                                        </label>
                                                        <input
                                                            id={`seller-note-${order.id}`}
                                                            type="text"
                                                            value={draft.note}
                                                            onChange={(e) => updateOrderDraft(order.id, "note", e.target.value)}
                                                            placeholder="e.g. Packed and dispatched"
                                                            className="field-input"
                                                        />
                                                    </div>

                                                    <div className="admin-order-save-col">
                                                        <button
                                                            type="button"
                                                            className="btn btn-primary btn-full"
                                                            onClick={() => handleUpdateOrderStatus(order)}
                                                            disabled={savingOrderId === order.id}
                                                        >
                                                            {savingOrderId === order.id ? (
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
                                            )}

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
                    </section>
                )}
            </div>

            {editingProduct && (
                <div
                    className="seller-modal-backdrop"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setEditingProduct(null);
                    }}
                >
                    <div
                        className="seller-modal-card"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="seller-edit-modal-title"
                    >
                        <div className="seller-modal-header">
                            <h2 id="seller-edit-modal-title">Edit Product Details</h2>
                            <button
                                type="button"
                                className="seller-modal-close"
                                onClick={() => setEditingProduct(null)}
                                aria-label="Close edit product dialog"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveEdit} className="seller-modal-form">
                            <div className="field-group">
                                <label htmlFor="edit-prod-name" className="field-label">Product Name</label>
                                <input
                                    id="edit-prod-name"
                                    type="text"
                                    required
                                    value={editForm.name}
                                    onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                                    className="field-input"
                                />
                            </div>

                            <div className="seller-three-col">
                                <div className="field-group">
                                    <label htmlFor="edit-prod-price" className="field-label">Price (₹)</label>
                                    <input
                                        id="edit-prod-price"
                                        type="number"
                                        step="0.01"
                                        min="0.01"
                                        required
                                        value={editForm.price}
                                        onChange={(e) => setEditForm((prev) => ({ ...prev, price: e.target.value }))}
                                        className="field-input"
                                    />
                                </div>

                                <div className="field-group">
                                    <label htmlFor="edit-prod-stock" className="field-label">Stock Qty</label>
                                    <input
                                        id="edit-prod-stock"
                                        type="number"
                                        step="1"
                                        min="0"
                                        required
                                        value={editForm.stock}
                                        onChange={(e) => setEditForm((prev) => ({ ...prev, stock: e.target.value }))}
                                        className="field-input"
                                    />
                                </div>

                                <div className="field-group">
                                    <label htmlFor="edit-prod-cat" className="field-label">Category</label>
                                    <select
                                        id="edit-prod-cat"
                                        value={editForm.category}
                                        onChange={(e) => setEditForm((prev) => ({ ...prev, category: e.target.value }))}
                                        className="field-select"
                                    >
                                        {categories.map((cat) => (
                                            <option key={cat.id} value={cat.id}>
                                                {cat.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="field-group">
                                <label htmlFor="edit-prod-desc" className="field-label">Description</label>
                                <textarea
                                    id="edit-prod-desc"
                                    rows={3}
                                    value={editForm.description}
                                    onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))}
                                    className="field-textarea"
                                />
                            </div>

                            <div className="field-group">
                                <label htmlFor="edit-prod-image" className="field-label">Replace Image (Optional)</label>
                                <input
                                    id="edit-prod-image"
                                    type="file"
                                    accept="image/*"
                                    className="field-input"
                                    onChange={(e) => {
                                        const file = e.target.files[0];
                                        if (!file) return;
                                        if (editPreview) URL.revokeObjectURL(editPreview);
                                        setEditImage(file);
                                        setEditPreview(URL.createObjectURL(file));
                                    }}
                                />
                                {editPreview && (
                                    <img src={editPreview} alt="Updated product preview" className="edit-image-thumb" />
                                )}
                            </div>

                            {editError && (
                                <div className="status-banner error" role="alert">
                                    <AlertCircle size={16} aria-hidden="true" />
                                    <span>{editError}</span>
                                </div>
                            )}

                            <div className="seller-modal-actions">
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => setEditingProduct(null)}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                                    {savingEdit ? "Saving…" : "Save Changes"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default SellerHub;

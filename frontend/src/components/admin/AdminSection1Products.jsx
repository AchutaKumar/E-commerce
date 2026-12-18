import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Plus,
    Pencil,
    Trash2,
    Layers,
    FolderTree,
    AlertTriangle,
    PackageCheck,
    X,
} from "lucide-react";
import { authFetch } from "../../utils/auth";
import { apiUrl } from "../../utils/api";
import { useToast } from "../../context/ToastContext";

const EMPTY_PRODUCT_FORM = {
    name: "",
    price: "",
    stock: "10",
    low_stock_threshold: "5",
    hide_when_out_of_stock: false,
    category: "",
    description: "",
    video_url: "",
    tags: "",
};

const EMPTY_VARIATION_FORM = {
    sku: "",
    size: "",
    color: "",
    material: "",
    price_adjustment: "0.00",
    stock: "5",
};

const EMPTY_CATEGORY_FORM = {
    name: "",
    parent: "",
    collection_tag: "",
};

const AdminSection1Products = () => {
    const { showToast } = useToast();
    const [loading, setLoading] = useState(true);
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [summary, setSummary] = useState({
        total_products: 0,
        low_stock_count: 0,
        out_of_stock_count: 0,
        auto_hide_out_of_stock: false,
    });
    const [subTab, setSubTab] = useState("catalog"); // catalog | categories | stock
    const [stockFilter, setStockFilter] = useState("all"); // all | low | out
    const [searchTerm, setSearchTerm] = useState("");

    const [editingProductId, setEditingProductId] = useState(null);
    const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
    const [imageFile, setImageFile] = useState(null);
    const [showProductForm, setShowProductForm] = useState(false);
    const [savingProduct, setSavingProduct] = useState(false);

    const [variationProduct, setVariationProduct] = useState(null);
    const [variationForm, setVariationForm] = useState(EMPTY_VARIATION_FORM);
    const [savingVariation, setSavingVariation] = useState(false);

    const [editingCategoryId, setEditingCategoryId] = useState(null);
    const [categoryForm, setCategoryForm] = useState(EMPTY_CATEGORY_FORM);
    const [savingCategory, setSavingCategory] = useState(false);
    const [quickCatOpen, setQuickCatOpen] = useState(false);
    const [quickCatName, setQuickCatName] = useState("");
    const [savingQuickCat, setSavingQuickCat] = useState(false);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteReason, setDeleteReason] = useState("");
    const [deletingProduct, setDeletingProduct] = useState(false);

    const loadCatalog = useCallback(async () => {
        setLoading(true);
        try {
            const res = await authFetch(apiUrl("/api/admin/catalog/"));
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to load catalog.");
            }
            const nextProducts = data.products || [];
            setProducts(nextProducts);
            setCategories(data.categories || []);
            setSummary(
                data.inventory_summary || {
                    total_products: nextProducts.length,
                    low_stock_count: 0,
                    out_of_stock_count: 0,
                    auto_hide_out_of_stock: false,
                }
            );
            setVariationProduct((prev) =>
                prev ? nextProducts.find((p) => p.id === prev.id) || null : null
            );
        } catch (err) {
            showToast(err.message || "Unable to load catalog.", "error");
        } finally {
            setLoading(false);
        }
    }, [showToast]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(() => {
            if (active) loadCatalog();
        });
        return () => {
            active = false;
        };
    }, [loadCatalog]);

    const filteredProducts = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return products.filter((p) => {
            if (stockFilter === "low" && !p.is_low_stock) return false;
            if (stockFilter === "out" && p.stock > 0) return false;
            if (!q) return true;
            return (
                p.name.toLowerCase().includes(q) ||
                (p.tags || "").toLowerCase().includes(q) ||
                (p.category_name || "").toLowerCase().includes(q)
            );
        });
    }, [products, searchTerm, stockFilter]);

    const openAddProduct = () => {
        setEditingProductId(null);
        setProductForm({
            ...EMPTY_PRODUCT_FORM,
            category: categories[0]?.id ? String(categories[0].id) : "",
        });
        setImageFile(null);
        setShowProductForm(true);
    };

    const openEditProduct = (product) => {
        setEditingProductId(product.id);
        setProductForm({
            name: product.name || "",
            price: String(product.price ?? ""),
            stock: String(product.stock ?? "0"),
            low_stock_threshold: String(product.low_stock_threshold ?? "5"),
            hide_when_out_of_stock: Boolean(product.hide_when_out_of_stock),
            category: product.category ? String(product.category) : "",
            description: product.description || "",
            video_url: product.video_url || "",
            tags: product.tags || "",
        });
        setImageFile(null);
        setShowProductForm(true);
    };

    const handleProductSubmit = async (e) => {
        e.preventDefault();
        setSavingProduct(true);
        try {
            const payload = new FormData();
            Object.entries(productForm).forEach(([key, value]) => {
                payload.append(key, typeof value === "boolean" ? (value ? "true" : "false") : value);
            });
            if (imageFile) {
                payload.append("image", imageFile);
            }

            const endpoint = editingProductId
                ? `/api/admin/catalog/products/${editingProductId}/`
                : "/api/admin/catalog/products/";
            const res = await authFetch(apiUrl(endpoint), {
                method: editingProductId ? "PATCH" : "POST",
                body: payload,
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Failed to save product.");
            }
            showToast(editingProductId ? "Product updated." : "Product created.", "success");
            setShowProductForm(false);
            setEditingProductId(null);
            await loadCatalog();
        } catch (err) {
            showToast(err.message || "Error saving product.", "error");
        } finally {
            setSavingProduct(false);
        }
    };

    const handleDeleteProduct = (product) => {
        setDeleteTarget(product);
        setDeleteReason("");
    };

    const confirmDeleteProduct = async (e) => {
        e.preventDefault();
        if (!deleteTarget) return;
        const trimmedReason = deleteReason.trim();
        if (deleteTarget.seller && !trimmedReason) {
            showToast("Please enter a reason to send to the seller.", "error");
            return;
        }
        setDeletingProduct(true);
        try {
            const res = await authFetch(apiUrl(`/api/admin/catalog/products/${deleteTarget.id}/`), {
                method: "DELETE",
                body: JSON.stringify({ reason: trimmedReason }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Unable to delete product.");
            }
            if (data.seller_notified) {
                showToast(
                    data.email_sent
                        ? `Deleted "${deleteTarget.name}" & sent reason to seller via Seller Hub & email.`
                        : `Deleted "${deleteTarget.name}" & sent reason to seller in Seller Hub.`,
                    "success"
                );
            } else {
                showToast(`Product "${deleteTarget.name}" removed.`, "success");
            }
            setDeleteTarget(null);
            setDeleteReason("");
            await loadCatalog();
        } catch (err) {
            showToast(err.message || "Delete failed.", "error");
        } finally {
            setDeletingProduct(false);
        }
    };

    const handleQuickStockSave = async (product, nextStock, nextThreshold, nextHide) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/catalog/products/${product.id}/`), {
                method: "PATCH",
                body: JSON.stringify({
                    stock: Number(nextStock),
                    low_stock_threshold: Number(nextThreshold),
                    hide_when_out_of_stock: Boolean(nextHide),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to update stock.");
            }
            showToast(`Inventory updated for ${product.name}.`, "success");
            await loadCatalog();
        } catch (err) {
            showToast(err.message || "Failed to update inventory.", "error");
        }
    };

    const handleToggleGlobalAutoHide = async () => {
        const nextVal = !summary.auto_hide_out_of_stock;
        try {
            const res = await authFetch(apiUrl("/api/admin/settings/"), {
                method: "PATCH",
                body: JSON.stringify({ auto_hide_out_of_stock: nextVal }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to update store auto-hide setting.");
            }
            setSummary((prev) => ({ ...prev, auto_hide_out_of_stock: data.auto_hide_out_of_stock }));
            showToast(
                nextVal
                    ? "Out-of-stock products are now automatically hidden on storefront."
                    : "Out-of-stock products are visible as Sold Out.",
                "success"
            );
        } catch (err) {
            showToast(err.message || "Could not update setting (requires Settings permission).", "error");
        }
    };

    const handleAddVariation = async (e) => {
        e.preventDefault();
        if (!variationProduct) return;
        setSavingVariation(true);
        try {
            const res = await authFetch(
                apiUrl(`/api/admin/catalog/products/${variationProduct.id}/variations/`),
                {
                    method: "POST",
                    body: JSON.stringify({
                        ...variationForm,
                        stock: Number(variationForm.stock || 0),
                    }),
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Failed to add variation.");
            }
            showToast("Variation SKU added.", "success");
            setVariationForm(EMPTY_VARIATION_FORM);
            await loadCatalog();
        } catch (err) {
            showToast(err.message || "Failed to add variation.", "error");
        } finally {
            setSavingVariation(false);
        }
    };

    const handleDeleteVariation = async (variationId) => {
        try {
            const res = await authFetch(apiUrl(`/api/admin/catalog/variations/${variationId}/`), {
                method: "DELETE",
            });
            if (!res.ok) {
                throw new Error("Failed to remove variation.");
            }
            showToast("Variation removed.", "success");
            await loadCatalog();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleCategorySubmit = async (e) => {
        e.preventDefault();
        setSavingCategory(true);
        try {
            const body = {
                name: categoryForm.name.trim(),
                parent: categoryForm.parent ? Number(categoryForm.parent) : null,
                collection_tag: categoryForm.collection_tag.trim(),
            };
            const url = editingCategoryId
                ? `/api/admin/catalog/categories/${editingCategoryId}/`
                : "/api/admin/catalog/categories/";
            const res = await authFetch(apiUrl(url), {
                method: editingCategoryId ? "PATCH" : "POST",
                body: JSON.stringify(body),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || Object.values(data).flat()[0] || "Failed to save category.");
            }
            showToast(editingCategoryId ? "Category updated." : "Category created.", "success");
            setEditingCategoryId(null);
            setCategoryForm(EMPTY_CATEGORY_FORM);
            await loadCatalog();
        } catch (err) {
            showToast(err.message || "Category save failed.", "error");
        } finally {
            setSavingCategory(false);
        }
    };

    const handleDeleteCategory = async (cat) => {
        if (!window.confirm(`Delete category "${cat.name}"?`)) return;
        try {
            const res = await authFetch(apiUrl(`/api/admin/catalog/categories/${cat.id}/`), {
                method: "DELETE",
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Cannot delete category in use.");
            }
            showToast("Category removed.", "success");
            await loadCatalog();
        } catch (err) {
            showToast(err.message, "error");
        }
    };

    const handleQuickCreateCategory = async () => {
        const trimmed = quickCatName.trim();
        if (!trimmed || savingQuickCat) {
            if (!trimmed) showToast("Enter a category name.", "error");
            return;
        }
        setSavingQuickCat(true);
        try {
            const res = await authFetch(apiUrl("/api/admin/catalog/categories/"), {
                method: "POST",
                body: JSON.stringify({ name: trimmed }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to create category.");
            }
            setCategories((prev) =>
                [...prev, data].sort((a, b) => a.name.localeCompare(b.name))
            );
            setProductForm((prev) => ({ ...prev, category: String(data.id) }));
            setQuickCatName("");
            setQuickCatOpen(false);
            showToast(`Category "${data.name}" created and selected.`, "success");
        } catch (err) {
            showToast(err.message || "Could not create category.", "error");
        } finally {
            setSavingQuickCat(false);
        }
    };

    return (
        <div className="admin-section-content">
            <div className="admin-section-header">
                <div>
                    <p className="admin-section-kicker">SECTION 1</p>
                    <h2>Product &amp; Inventory Management</h2>
                    <p>Control catalog listings, media &amp; videos, SKUs &amp; variations, category hierarchy, and live stock thresholds.</p>
                </div>
                <div className="admin-header-actions">
                    <button
                        type="button"
                        className="btn-admin-ghost"
                        onClick={() => {
                            setShowProductForm(false);
                            setSubTab("categories");
                        }}
                    >
                        <FolderTree size={16} aria-hidden="true" />
                        <span>Create Category</span>
                    </button>
                    <button type="button" className="btn-admin-primary" onClick={openAddProduct}>
                        <Plus size={16} aria-hidden="true" />
                        <span>Add Product</span>
                    </button>
                </div>
            </div>

            {/* Real-time Stock Tracking KPIs */}
            <div className="admin-kpi-row">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">Total Catalog Items</span>
                    <strong className="admin-kpi-value">{summary.total_products}</strong>
                </div>
                <div className="admin-kpi-card is-warning">
                    <span className="admin-kpi-label">Low Stock Alerts</span>
                    <strong className="admin-kpi-value">{summary.low_stock_count}</strong>
                </div>
                <div className="admin-kpi-card is-danger">
                    <span className="admin-kpi-label">Out of Stock</span>
                    <strong className="admin-kpi-value">{summary.out_of_stock_count}</strong>
                </div>
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">Auto-Hide Out of Stock</span>
                    <div className="admin-kpi-toggle-row">
                        <strong>{summary.auto_hide_out_of_stock ? "Enabled" : "Disabled"}</strong>
                        <button
                            type="button"
                            className="btn-admin-ghost btn-sm"
                            onClick={handleToggleGlobalAutoHide}
                        >
                            Toggle
                        </button>
                    </div>
                </div>
            </div>

            {/* Sub-tabs for Section 1 */}
            <div className="admin-subtabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "catalog"}
                    className={`admin-subtab ${subTab === "catalog" ? "active" : ""}`}
                    onClick={() => setSubTab("catalog")}
                >
                    Catalog &amp; Variations
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "categories"}
                    className={`admin-subtab ${subTab === "categories" ? "active" : ""}`}
                    onClick={() => setSubTab("categories")}
                >
                    Categories &amp; Collections ({categories.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === "stock"}
                    className={`admin-subtab ${subTab === "stock" ? "active" : ""}`}
                    onClick={() => setSubTab("stock")}
                >
                    Stock Tracking &amp; Alerts
                </button>
            </div>

            {showProductForm && (
                <form className="admin-card admin-form-panel" onSubmit={handleProductSubmit}>
                    <div className="admin-card-head">
                        <h3>{editingProductId ? "Edit Product Listing" : "Add New Product"}</h3>
                        <button
                            type="button"
                            className="admin-icon-close"
                            onClick={() => setShowProductForm(false)}
                            aria-label="Close form"
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <div className="admin-form-grid">
                        <div className="field-group">
                            <label className="field-label">Product Name *</label>
                            <input
                                type="text"
                                className="field-input"
                                value={productForm.name}
                                onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <div className="admin-inline-label-row">
                                <label className="field-label">Category *</label>
                                <button
                                    type="button"
                                    className="admin-inline-text-btn"
                                    onClick={() => setQuickCatOpen((prev) => !prev)}
                                >
                                    {quickCatOpen ? "Cancel" : "+ New Category"}
                                </button>
                            </div>
                            <select
                                className="field-input"
                                value={productForm.category}
                                onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                                required
                            >
                                <option value="">Select category...</option>
                                {categories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.parent_name ? `${c.parent_name} -> ${c.name}` : c.name}
                                    </option>
                                ))}
                            </select>
                            {quickCatOpen && (
                                <div className="admin-quick-category-row">
                                    <input
                                        type="text"
                                        className="field-input"
                                        placeholder="New category name"
                                        value={quickCatName}
                                        onChange={(e) => setQuickCatName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                handleQuickCreateCategory();
                                            }
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className="btn-admin-primary btn-sm"
                                        onClick={handleQuickCreateCategory}
                                        disabled={savingQuickCat}
                                    >
                                        {savingQuickCat ? "Adding..." : "Add"}
                                    </button>
                                </div>
                            )}
                        </div>
                        <div className="field-group">
                            <label className="field-label">Price (INR) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                className="field-input"
                                value={productForm.price}
                                onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Stock Units *</label>
                            <input
                                type="number"
                                min="0"
                                className="field-input"
                                value={productForm.stock}
                                onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Low-Stock Alert Threshold</label>
                            <input
                                type="number"
                                min="0"
                                className="field-input"
                                value={productForm.low_stock_threshold}
                                onChange={(e) =>
                                    setProductForm({ ...productForm, low_stock_threshold: e.target.value })
                                }
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Tags (comma separated)</label>
                            <input
                                type="text"
                                className="field-input"
                                placeholder="summer, bestseller, eco"
                                value={productForm.tags}
                                onChange={(e) => setProductForm({ ...productForm, tags: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Product Video URL (MP4 / YouTube)</label>
                            <input
                                type="url"
                                className="field-input"
                                placeholder="https://..."
                                value={productForm.video_url}
                                onChange={(e) => setProductForm({ ...productForm, video_url: e.target.value })}
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Product Image</label>
                            <input
                                type="file"
                                accept="image/*"
                                className="field-input"
                                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                            />
                        </div>
                        <div className="field-group admin-col-span-full">
                            <label className="field-label">Description *</label>
                            <textarea
                                rows={3}
                                className="field-input"
                                value={productForm.description}
                                onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group admin-col-span-full">
                            <label className="admin-checkbox-row">
                                <input
                                    type="checkbox"
                                    checked={productForm.hide_when_out_of_stock}
                                    onChange={(e) =>
                                        setProductForm({
                                            ...productForm,
                                            hide_when_out_of_stock: e.target.checked,
                                        })
                                    }
                                />
                                <span>Automatically hide this product from storefront when stock hits 0</span>
                            </label>
                        </div>
                    </div>
                    <div className="admin-form-footer">
                        <button
                            type="button"
                            className="btn-admin-ghost"
                            onClick={() => setShowProductForm(false)}
                        >
                            Cancel
                        </button>
                        <button type="submit" className="btn-admin-primary" disabled={savingProduct}>
                            {savingProduct ? "Saving..." : editingProductId ? "Save Changes" : "Create Product"}
                        </button>
                    </div>
                </form>
            )}

            {subTab === "catalog" && (
                <>
                    <div className="admin-toolbar">
                        <input
                            type="search"
                            className="field-input admin-search-input"
                            placeholder="Search products by name, category, or tag..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>

                    {loading ? (
                        <div className="admin-loading-box">Loading catalog...</div>
                    ) : (
                        <div className="admin-card admin-table-card">
                            <div className="admin-table-wrap">
                                <table className="admin-table">
                                    <thead>
                                        <tr>
                                            <th>Product</th>
                                            <th>Category &amp; Tags</th>
                                            <th>Price</th>
                                            <th>Stock</th>
                                            <th>Variations</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredProducts.map((p) => (
                                            <tr key={p.id}>
                                                <td>
                                                    <div className="admin-product-cell">
                                                        <strong>{p.name}</strong>
                                                        {p.seller && (
                                                            <div className="admin-muted-text">
                                                                Seller: {p.seller_store_name || p.seller_username}
                                                            </div>
                                                        )}
                                                        {p.video_url && (
                                                            <span className="admin-pill is-info">Has Video</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div>{p.category_name || "Uncategorized"}</div>
                                                    {p.tags && (
                                                        <small className="admin-muted-text">Tags: {p.tags}</small>
                                                    )}
                                                </td>
                                                <td>₹{Number(p.price).toFixed(2)}</td>
                                                <td>
                                                    <span
                                                        className={`admin-pill ${
                                                            p.stock <= 0
                                                                ? "is-danger"
                                                                : p.is_low_stock
                                                                ? "is-warning"
                                                                : "is-success"
                                                        }`}
                                                    >
                                                        {p.stock} units
                                                    </span>
                                                </td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="btn-admin-ghost btn-sm"
                                                        onClick={() => setVariationProduct(p)}
                                                    >
                                                        <Layers size={14} aria-hidden="true" />
                                                        <span>{p.variations?.length || 0} SKUs</span>
                                                    </button>
                                                </td>
                                                <td>
                                                    <div className="admin-row-actions">
                                                        <button
                                                            type="button"
                                                            className="btn-admin-ghost btn-sm"
                                                            onClick={() => openEditProduct(p)}
                                                        >
                                                            <Pencil size={14} aria-hidden="true" />
                                                            <span>Edit</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-admin-danger btn-sm"
                                                            onClick={() => handleDeleteProduct(p)}
                                                        >
                                                            <Trash2 size={14} aria-hidden="true" />
                                                            <span>Delete</span>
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

                    {/* Variations Drawer / Panel */}
                    {variationProduct && (
                        <div className="admin-card admin-form-panel">
                            <div className="admin-card-head">
                                <h3>
                                    Variations &amp; SKUs — {variationProduct.name}
                                </h3>
                                <button
                                    type="button"
                                    className="admin-icon-close"
                                    onClick={() => setVariationProduct(null)}
                                    aria-label="Close variations manager"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            {variationProduct.variations?.length > 0 ? (
                                <div className="admin-table-wrap">
                                    <table className="admin-table">
                                        <thead>
                                            <tr>
                                                <th>SKU</th>
                                                <th>Size</th>
                                                <th>Color</th>
                                                <th>Material</th>
                                                <th>Price Delta</th>
                                                <th>Stock</th>
                                                <th></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {variationProduct.variations.map((v) => (
                                                <tr key={v.id}>
                                                    <td><code>{v.sku}</code></td>
                                                    <td>{v.size || "—"}</td>
                                                    <td>{v.color || "—"}</td>
                                                    <td>{v.material || "—"}</td>
                                                    <td>{Number(v.price_adjustment) >= 0 ? `+₹${v.price_adjustment}` : `-₹${Math.abs(v.price_adjustment)}`}</td>
                                                    <td>{v.stock}</td>
                                                    <td>
                                                        <button
                                                            type="button"
                                                            className="btn-admin-danger btn-sm"
                                                            onClick={() => handleDeleteVariation(v.id)}
                                                        >
                                                            Remove
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <p className="admin-muted-text">No variations added yet for this product.</p>
                            )}

                            <form className="admin-inline-variation-form" onSubmit={handleAddVariation}>
                                <input
                                    type="text"
                                    className="field-input"
                                    placeholder="SKU * (e.g. TEE-BLK-M)"
                                    value={variationForm.sku}
                                    onChange={(e) => setVariationForm({ ...variationForm, sku: e.target.value })}
                                    required
                                />
                                <input
                                    type="text"
                                    className="field-input"
                                    placeholder="Size (e.g. M)"
                                    value={variationForm.size}
                                    onChange={(e) => setVariationForm({ ...variationForm, size: e.target.value })}
                                />
                                <input
                                    type="text"
                                    className="field-input"
                                    placeholder="Color (e.g. Navy)"
                                    value={variationForm.color}
                                    onChange={(e) => setVariationForm({ ...variationForm, color: e.target.value })}
                                />
                                <input
                                    type="text"
                                    className="field-input"
                                    placeholder="Material (e.g. Cotton)"
                                    value={variationForm.material}
                                    onChange={(e) => setVariationForm({ ...variationForm, material: e.target.value })}
                                />
                                <input
                                    type="number"
                                    step="0.01"
                                    className="field-input"
                                    placeholder="Price delta"
                                    value={variationForm.price_adjustment}
                                    onChange={(e) =>
                                        setVariationForm({ ...variationForm, price_adjustment: e.target.value })
                                    }
                                />
                                <input
                                    type="number"
                                    min="0"
                                    className="field-input"
                                    placeholder="Stock"
                                    value={variationForm.stock}
                                    onChange={(e) => setVariationForm({ ...variationForm, stock: e.target.value })}
                                    required
                                />
                                <button type="submit" className="btn-admin-primary" disabled={savingVariation}>
                                    {savingVariation ? "Adding..." : "Add SKU"}
                                </button>
                            </form>
                        </div>
                    )}
                </>
            )}

            {subTab === "categories" && (
                <div className="admin-split-grid">
                    <form className="admin-card admin-form-panel" onSubmit={handleCategorySubmit}>
                        <h3>
                            <FolderTree size={16} aria-hidden="true" />{" "}
                            {editingCategoryId ? "Edit Category" : "New Category / Subcategory"}
                        </h3>
                        <div className="field-group">
                            <label className="field-label">Category Name *</label>
                            <input
                                type="text"
                                className="field-input"
                                value={categoryForm.name}
                                onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                                required
                            />
                        </div>
                        <div className="field-group">
                            <label className="field-label">Parent Category (for Subcategories)</label>
                            <select
                                className="field-input"
                                value={categoryForm.parent}
                                onChange={(e) => setCategoryForm({ ...categoryForm, parent: e.target.value })}
                            >
                                <option value="">None (Top-level Category)</option>
                                {categories
                                    .filter((c) => c.id !== editingCategoryId)
                                    .map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                            </select>
                        </div>
                        <div className="field-group">
                            <label className="field-label">Collection Label</label>
                            <input
                                type="text"
                                className="field-input"
                                placeholder="e.g. Seasonal Arrivals, Essentials"
                                value={categoryForm.collection_tag}
                                onChange={(e) =>
                                    setCategoryForm({ ...categoryForm, collection_tag: e.target.value })
                                }
                            />
                        </div>
                        <div className="admin-form-footer">
                            {editingCategoryId && (
                                <button
                                    type="button"
                                    className="btn-admin-ghost"
                                    onClick={() => {
                                        setEditingCategoryId(null);
                                        setCategoryForm(EMPTY_CATEGORY_FORM);
                                    }}
                                >
                                    Cancel
                                </button>
                            )}
                            <button type="submit" className="btn-admin-primary" disabled={savingCategory}>
                                {savingCategory ? "Saving..." : editingCategoryId ? "Update" : "Create Category"}
                            </button>
                        </div>
                    </form>

                    <div className="admin-card admin-table-card">
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Name</th>
                                        <th>Parent</th>
                                        <th>Collection</th>
                                        <th>Products</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {categories.map((cat) => (
                                        <tr key={cat.id}>
                                            <td><strong>{cat.name}</strong></td>
                                            <td>{cat.parent_name || "Top-level"}</td>
                                            <td>{cat.collection_tag || "—"}</td>
                                            <td>{cat.product_count ?? 0}</td>
                                            <td>
                                                <div className="admin-row-actions">
                                                    <button
                                                        type="button"
                                                        className="btn-admin-ghost btn-sm"
                                                        onClick={() => {
                                                            setEditingCategoryId(cat.id);
                                                            setCategoryForm({
                                                                name: cat.name,
                                                                parent: cat.parent ? String(cat.parent) : "",
                                                                collection_tag: cat.collection_tag || "",
                                                            });
                                                        }}
                                                    >
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn-admin-danger btn-sm"
                                                        onClick={() => handleDeleteCategory(cat)}
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {subTab === "stock" && (
                <>
                    <div className="admin-toolbar">
                        <div className="admin-chip-row">
                            <button
                                type="button"
                                className={`admin-filter-chip ${stockFilter === "all" ? "active" : ""}`}
                                onClick={() => setStockFilter("all")}
                            >
                                All Products ({products.length})
                            </button>
                            <button
                                type="button"
                                className={`admin-filter-chip ${stockFilter === "low" ? "active" : ""}`}
                                onClick={() => setStockFilter("low")}
                            >
                                <AlertTriangle size={13} aria-hidden="true" /> Low Stock ({summary.low_stock_count})
                            </button>
                            <button
                                type="button"
                                className={`admin-filter-chip ${stockFilter === "out" ? "active" : ""}`}
                                onClick={() => setStockFilter("out")}
                            >
                                <PackageCheck size={13} aria-hidden="true" /> Out of Stock ({summary.out_of_stock_count})
                            </button>
                        </div>
                    </div>

                    <div className="admin-card admin-table-card">
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Product</th>
                                        <th>Current Stock</th>
                                        <th>Alert Threshold</th>
                                        <th>Auto-Hide @ 0</th>
                                        <th>Quick Update</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredProducts.map((p) => (
                                        <StockRowEditor
                                            key={p.id}
                                            product={p}
                                            onSave={handleQuickStockSave}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {deleteTarget && (
                <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-product-title">
                    <form className="admin-modal-sheet admin-form-panel" onSubmit={confirmDeleteProduct}>
                        <div className="admin-card-head">
                            <h3 id="delete-product-title">Delete Product — {deleteTarget.name}</h3>
                            <button
                                type="button"
                                className="admin-icon-close"
                                onClick={() => setDeleteTarget(null)}
                                aria-label="Cancel delete"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <p className="admin-muted-text">
                            {deleteTarget.seller
                                ? `This listing belongs to seller "${deleteTarget.seller_store_name || deleteTarget.seller_username}". Admin deletion removes it immediately (even with existing orders) and sends your reason directly to the seller.`
                                : "Are you sure you want to delete this product listing immediately? Historical order records will remain intact."}
                        </p>
                        <div className="field-group">
                            <label htmlFor="admin-delete-reason" className="field-label">
                                {deleteTarget.seller
                                    ? "Reason for Seller (Required — sent via Seller Hub & Email) *"
                                    : "Removal Note (Optional)"}
                            </label>
                            <textarea
                                id="admin-delete-reason"
                                rows={3}
                                className="field-input"
                                placeholder="e.g. Policy violation, inaccurate specifications, or discontinued supplier listing..."
                                value={deleteReason}
                                onChange={(e) => setDeleteReason(e.target.value)}
                                required={Boolean(deleteTarget.seller)}
                            />
                        </div>
                        <div className="admin-form-footer">
                            <button
                                type="button"
                                className="btn-admin-ghost"
                                onClick={() => setDeleteTarget(null)}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="btn-admin-danger"
                                disabled={deletingProduct}
                            >
                                {deletingProduct
                                    ? "Deleting..."
                                    : deleteTarget.seller
                                    ? "Delete & Send Reason to Seller"
                                    : "Confirm Delete"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

const StockRowEditor = ({ product, onSave }) => {
    const [stock, setStock] = useState(String(product.stock ?? 0));
    const [threshold, setThreshold] = useState(String(product.low_stock_threshold ?? 5));
    const [hideOut, setHideOut] = useState(Boolean(product.hide_when_out_of_stock));

    return (
        <tr>
            <td>
                <strong>{product.name}</strong>
                {product.is_low_stock && (
                    <span className="admin-pill is-warning" style={{ marginLeft: 8 }}>
                        Low Stock
                    </span>
                )}
            </td>
            <td>
                <input
                    type="number"
                    min="0"
                    className="field-input admin-compact-num"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                />
            </td>
            <td>
                <input
                    type="number"
                    min="0"
                    className="field-input admin-compact-num"
                    value={threshold}
                    onChange={(e) => setThreshold(e.target.value)}
                />
            </td>
            <td>
                <input
                    type="checkbox"
                    checked={hideOut}
                    onChange={(e) => setHideOut(e.target.checked)}
                    aria-label={`Hide ${product.name} when out of stock`}
                />
            </td>
            <td>
                <button
                    type="button"
                    className="btn-admin-primary btn-sm"
                    onClick={() => onSave(product, stock, threshold, hideOut)}
                >
                    Save Stock
                </button>
            </td>
        </tr>
    );
};

export default AdminSection1Products;

import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, PlusSquare, UploadCloud, X, CheckCircle2, AlertCircle, Package, Truck } from "lucide-react";
import { authFetch } from "../utils/auth";
import { apiUrl } from "../utils/api";
import { useToast } from "../context/ToastContext";
import { usePageTitle } from "../utils/usePageTitle";
import "../static/AdminAddProduct.css";

const AdminAddProduct = () => {
    const navigate = useNavigate();
    const { showToast } = useToast();

    usePageTitle("Add Product — Admin");

    const [categories, setCategories] = useState([]);
    const [form, setForm] = useState({
        name: "",
        price: "",
        description: "",
        category: ""
    });
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [isDragging, setIsDragging] = useState(false);

    const [loading, setLoading] = useState(false);
    const [msg, setMsg] = useState({ text: "", type: "" });

    useEffect(() => {
        const fetchCategories = async () => {
            try {
                const res = await fetch(apiUrl("/api/category/"));
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data)) {
                        setCategories(data);
                    }
                }
            } catch (err) {
                console.error("Failed to load categories", err);
            }
        };
        fetchCategories();
    }, []);

    useEffect(() => {
        return () => {
            if (imagePreview) {
                URL.revokeObjectURL(imagePreview);
            }
        };
    }, [imagePreview]);

    const handleInputChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
    };

    const assignImageFile = (file) => {
        if (!file) return;
        if (imagePreview) {
            URL.revokeObjectURL(imagePreview);
        }
        setImageFile(file);
        setImagePreview(URL.createObjectURL(file));
    };

    const handleImageChange = (e) => {
        assignImageFile(e.target.files[0]);
    };

    const handleClearImage = () => {
        if (imagePreview) {
            URL.revokeObjectURL(imagePreview);
        }
        setImageFile(null);
        setImagePreview(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setMsg({ text: "", type: "" });

        if (!form.category) {
            setMsg({ text: "Please select a category.", type: "error" });
            setLoading(false);
            return;
        }

        if (parseFloat(form.price) <= 0 || Number.isNaN(parseFloat(form.price))) {
            setMsg({ text: "Price must be a positive number.", type: "error" });
            setLoading(false);
            return;
        }

        try {
            const formData = new FormData();
            formData.append("name", form.name);
            formData.append("price", form.price);
            formData.append("description", form.description);
            formData.append("category", form.category);
            if (imageFile) {
                formData.append("image", imageFile);
            }

            const res = await authFetch(apiUrl("/api/products/create/"), {
                method: "POST",
                body: formData
            });

            if (res.ok) {
                setMsg({ text: "Product published to the storefront!", type: "success" });
                showToast(`Published "${form.name}" to the storefront.`, "success");
                setForm({ name: "", price: "", description: "", category: "" });
                handleClearImage();
            } else {
                const data = await res.json();
                setMsg({ text: data.error || "Failed to create product.", type: "error" });
            }
        } catch (err) {
            console.error("Error creating product:", err);
            setMsg({ text: "A network error occurred. Please try again.", type: "error" });
        } finally {
            setLoading(false);
        }
    };

    const selectedCategoryName =
        categories.find((c) => String(c.id) === String(form.category))?.name || "Category";
    const previewPrice = form.price && !Number.isNaN(parseFloat(form.price))
        ? `₹${parseFloat(form.price).toFixed(2)}`
        : "₹0.00";

    return (
        <div className="admin-dashboard-wrapper">
            <div className="admin-dashboard-container">
                <div className="page-breadcrumb-bar">
                    <button type="button" onClick={() => navigate(-1)} className="back-btn">
                        <ArrowLeft size={16} aria-hidden="true" />
                        <span>Back</span>
                    </button>

                    <Link to="/admin/orders" className="btn btn-secondary btn-sm">
                        <Truck size={14} aria-hidden="true" />
                        <span>Manage Orders</span>
                    </Link>
                </div>

                <div className="admin-workspace-grid">
                    <div className="admin-card">
                        <div className="admin-card-header">
                            <div className="admin-card-icon" aria-hidden="true">
                                <PlusSquare size={22} />
                            </div>
                            <div className="admin-title-group">
                                <p className="admin-kicker">INVENTORY MANAGEMENT</p>
                                <h1>Add New Product</h1>
                                <p>Publish a new item to the LoyalKart storefront catalog.</p>
                            </div>
                        </div>

                        <div className="admin-card-body">
                            <form onSubmit={handleSubmit} className="admin-form">
                                <div className="form-grid">
                                    <div className="field-group">
                                        <label htmlFor="name" className="field-label">Product Name</label>
                                        <input
                                            type="text"
                                            id="name"
                                            name="name"
                                            placeholder="e.g. Merino Wool Crewneck"
                                            value={form.name}
                                            onChange={handleInputChange}
                                            required
                                            className="field-input"
                                        />
                                    </div>

                                    <div className="field-group">
                                        <label htmlFor="price" className="field-label">Price (INR)</label>
                                        <input
                                            type="number"
                                            id="price"
                                            name="price"
                                            placeholder="0.00"
                                            step="0.01"
                                            min="0.01"
                                            value={form.price}
                                            onChange={handleInputChange}
                                            required
                                            className="field-input"
                                        />
                                    </div>
                                </div>

                                <div className="field-group">
                                    <label htmlFor="category" className="field-label">Category</label>
                                    <select
                                        id="category"
                                        name="category"
                                        value={form.category}
                                        onChange={handleInputChange}
                                        required
                                        className="field-select"
                                    >
                                        <option value="">Select a category…</option>
                                        {categories.map((cat) => (
                                            <option key={cat.id} value={cat.id}>
                                                {cat.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="field-group">
                                    <label htmlFor="description" className="field-label">Description</label>
                                    <textarea
                                        id="description"
                                        name="description"
                                        placeholder="Describe materials, dimensions, fit, and care details…"
                                        value={form.description}
                                        onChange={handleInputChange}
                                        rows={4}
                                        className="field-textarea"
                                    />
                                </div>

                                <div className="field-group">
                                    <label htmlFor="image" className="field-label">Product Image</label>
                                    <div
                                        className={`image-upload-wrapper ${isDragging ? "is-dragging" : ""}`}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            setIsDragging(true);
                                        }}
                                        onDragLeave={() => setIsDragging(false)}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            setIsDragging(false);
                                            const droppedFile = e.dataTransfer.files?.[0];
                                            if (droppedFile && droppedFile.type.startsWith("image/")) {
                                                assignImageFile(droppedFile);
                                            }
                                        }}
                                    >
                                        <input
                                            type="file"
                                            id="image"
                                            accept="image/*"
                                            onChange={handleImageChange}
                                            className="image-file-input"
                                            title="Choose a product image"
                                        />
                                        <div className="upload-prompt">
                                            <UploadCloud size={28} aria-hidden="true" />
                                            <span>Click to upload or drag &amp; drop an image</span>
                                            <small>PNG, JPG, or WEBP up to 10 MB</small>
                                        </div>
                                    </div>

                                    {imagePreview && (
                                        <div className="image-preview-container">
                                            <img src={imagePreview} alt="Product upload preview" />
                                            <button
                                                type="button"
                                                onClick={handleClearImage}
                                                className="remove-image-btn"
                                                aria-label="Remove selected image"
                                                title="Remove image"
                                            >
                                                <X size={15} />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {msg.text && (
                                    <div className={`status-banner ${msg.type}`} role="status">
                                        {msg.type === "success" ? (
                                            <CheckCircle2 size={17} aria-hidden="true" />
                                        ) : (
                                            <AlertCircle size={17} aria-hidden="true" />
                                        )}
                                        <span>{msg.text}</span>
                                    </div>
                                )}

                                <div className="admin-actions">
                                    <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={loading}>
                                        {loading ? "Publishing Product…" : "Publish Product"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>

                    <aside className="admin-preview-panel" aria-label="Live storefront card preview">
                        <p className="admin-preview-label">LIVE STOREFRONT PREVIEW</p>
                        <div className="admin-preview-card">
                            <div className="admin-preview-img-wrap">
                                {imagePreview ? (
                                    <img src={imagePreview} alt="Preview" />
                                ) : (
                                    <div className="image-fallback-box">
                                        <Package size={24} />
                                        <span>Image Preview</span>
                                    </div>
                                )}
                            </div>
                            <div className="admin-preview-body">
                                <span className="admin-preview-cat">{selectedCategoryName}</span>
                                <h3>{form.name.trim() || "Product Name"}</h3>
                                <p>{previewPrice}</p>
                            </div>
                        </div>
                    </aside>
                </div>
            </div>
        </div>
    );
};

export default AdminAddProduct;

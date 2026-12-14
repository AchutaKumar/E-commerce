import { useParams, useNavigate, Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Heart, ShoppingBag, ShieldCheck, Store, Truck, RotateCcw, AlertCircle, ChevronRight } from "lucide-react";
import useSWR from "swr";
import "../static/ProductDetails.css";
import { useCart } from "../context/CardContext";
import { useToast } from "../context/ToastContext";
import { isAuthenticated } from "../utils/auth.js";
import { apiUrl } from "../utils/api.js";
import { usePageTitle } from "../utils/usePageTitle";
import { isInWatchlist, toggleWatchlistItem, WATCHLIST_EVENT } from "../utils/watchlist.js";
import ProductCard from "../components/ProductCard";
import ProductImage from "../components/ProductImage";
import { ProductDetailSkeleton } from "../components/SkeletonLoader";

const fetcher = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Unable to load product details right now.");
    return res.json();
};

function ProductDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { addToCart, cartItems } = useCart();
    const { showToast } = useToast();

    const [prevId, setPrevId] = useState(id);
    const [quantity, setQuantity] = useState(1);
    const [addedToCart, setAddedToCart] = useState(false);
    const [addedToWatchlist, setAddedToWatchlist] = useState(() => isInWatchlist(id));

    if (id !== prevId) {
        setPrevId(id);
        setQuantity(1);
        setAddedToCart(false);
        setAddedToWatchlist(isInWatchlist(id));
    }

    useEffect(() => {
        window.scrollTo(0, 0);

        const syncWatchlist = () => setAddedToWatchlist(isInWatchlist(id));
        window.addEventListener(WATCHLIST_EVENT, syncWatchlist);
        return () => window.removeEventListener(WATCHLIST_EVENT, syncWatchlist);
    }, [id]);

    const { data: product, error, isLoading } = useSWR(apiUrl(`/api/products/${id}/`), fetcher);

    usePageTitle(
        product?.name || "Product Details",
        product?.description || "View product details, availability, and delivery information on LoyalKart."
    );

    const { data: relatedData } = useSWR(
        product?.category ? apiUrl(`/api/products/?category=${product.category.id}`) : null,
        fetcher
    );

    const { data: allData } = useSWR(
        product ? apiUrl("/api/products/") : null,
        fetcher
    );

    const relatedProducts = relatedData?.results
        ? relatedData.results.filter((p) => p.id !== product?.id).slice(0, 4)
        : [];

    const otherProducts = allData?.results
        ? allData.results.filter((p) => p.category?.id !== product?.category?.id && p.id !== product?.id).slice(0, 4)
        : [];

    const alreadyInBag = cartItems.some((item) => String(item.product) === String(id));

    const maxStock = typeof product?.stock === "number" ? product.stock : Number(product?.stock ?? 100);
    const outOfStock = Boolean(product && maxStock <= 0);
    const isLowStock = Boolean(product && maxStock > 0 && maxStock <= 5);

    const handleAddToCart = async () => {
        if (outOfStock) {
            showToast(`${product?.name || "This item"} is out of stock.`, "error");
            return;
        }
        if (!isAuthenticated()) {
            showToast("Please sign in to add items to your bag.", "info");
            navigate("/login");
            return;
        }
        const added = await addToCart(product, quantity);
        if (added) {
            setAddedToCart(true);
            setTimeout(() => setAddedToCart(false), 2200);
        }
    };

    const handleToggleWatchlist = () => {
        if (!isAuthenticated()) {
            showToast("Please sign in to manage your saved items.", "info");
            navigate("/login");
            return;
        }
        const nowSaved = toggleWatchlistItem(id);
        setAddedToWatchlist(nowSaved);
        showToast(
            nowSaved ? `Saved ${product?.name || "item"} to your watchlist.` : "Removed from saved items.",
            nowSaved ? "success" : "info"
        );
    };

    const handleIncrement = () => {
        const cap = Math.min(100, Math.max(1, maxStock));
        if (quantity < cap) setQuantity((q) => q + 1);
    };

    const handleDecrement = () => {
        if (quantity > 1) setQuantity((q) => q - 1);
    };

    if (isLoading) {
        return (
            <div className="product-detail-container">
                <div className="page-breadcrumb-bar">
                    <button type="button" onClick={() => navigate(-1)} className="back-btn">
                        <ArrowLeft size={16} aria-hidden="true" />
                        <span>Back</span>
                    </button>
                </div>
                <ProductDetailSkeleton />
            </div>
        );
    }

    if (error || !product) {
        return (
            <div className="product-detail-container">
                <div className="empty-state-panel is-error">
                    <div className="empty-state-icon">
                        <AlertCircle size={26} />
                    </div>
                    <h2>{error ? "Could not load product" : "Product not found"}</h2>
                    <p>{error ? error.message : "This product may no longer be available."}</p>
                    <Link to="/" className="btn btn-primary">
                        Return to Shop
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="product-detail-container">
            <div className="page-breadcrumb-bar">
                <nav className="breadcrumb-trail" aria-label="Breadcrumb">
                    <Link to="/">Shop</Link>
                    {product.category && (
                        <>
                            <ChevronRight size={13} aria-hidden="true" />
                            <Link to={`/?category=${product.category.id}`}>{product.category.name}</Link>
                        </>
                    )}
                    <ChevronRight size={13} aria-hidden="true" />
                    <span className="breadcrumb-current" aria-current="page">{product.name}</span>
                </nav>

                <button type="button" onClick={() => navigate(-1)} className="back-btn">
                    <ArrowLeft size={15} aria-hidden="true" />
                    <span>Back</span>
                </button>
            </div>

            <div className="product-detail-content">
                <div className="product-detail-image-wrapper">
                    <ProductImage
                        src={product.image}
                        alt={product.name}
                        className="product-detail-image"
                        eager
                    />
                </div>

                <div className="product-detail-info">
                    <div className="product-detail-header">
                        <div className="product-detail-badges">
                            <p className="product-detail-category">{product.category?.name || "Collection"}</p>
                            {product.seller_store_name && (
                                <span className="product-detail-seller-chip">
                                    <Store size={12} aria-hidden="true" />
                                    <span>Sold by {product.seller_store_name}</span>
                                </span>
                            )}
                        </div>
                        <h1 className="product-detail-title">{product.name}</h1>
                        <div className="product-detail-price-section">
                            <p className="product-detail-price">${parseFloat(product.price).toFixed(2)}</p>
                            <span
                                className={`product-detail-availability ${
                                    outOfStock ? "is-oos" : isLowStock ? "is-low" : ""
                                }`}
                            >
                                {outOfStock
                                    ? "Out of stock"
                                    : isLowStock
                                        ? `Only ${maxStock} left in stock`
                                        : `In stock · ${maxStock} available`}
                            </span>
                        </div>
                    </div>

                    <p className="product-detail-description">
                        {product.description || "Thoughtfully crafted for everyday reliability, blending clean design with durable materials."}
                    </p>

                    <div className="product-detail-specs">
                        <div className="spec-item">
                            <span className="spec-label">Dispatch</span>
                            <span className="spec-value">1–2 business days</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">Shipping</span>
                            <span className="spec-value">Free over $50</span>
                        </div>
                        <div className="spec-item">
                            <span className="spec-label">Returns</span>
                            <span className="spec-value">30-day policy</span>
                        </div>
                    </div>

                    <div className="product-detail-actions">
                        <div className="quantity-selector" aria-label="Quantity selector">
                            <button
                                type="button"
                                className="quantity-btn minus"
                                onClick={handleDecrement}
                                disabled={quantity <= 1}
                                aria-label="Decrease quantity"
                            >
                                −
                            </button>
                            <input
                                type="number"
                                value={quantity}
                                onChange={(e) => {
                                    const val = parseInt(e.target.value, 10);
                                    const cap = Math.min(100, Math.max(1, maxStock));
                                    if (!Number.isNaN(val) && val > 0 && val <= cap) setQuantity(val);
                                }}
                                className="quantity-input"
                                min="1"
                                max={Math.min(100, Math.max(1, maxStock))}
                                disabled={outOfStock}
                                aria-label="Quantity"
                            />
                            <button
                                type="button"
                                className="quantity-btn plus"
                                onClick={handleIncrement}
                                disabled={outOfStock || quantity >= Math.min(100, maxStock)}
                                aria-label="Increase quantity"
                            >
                                +
                            </button>
                        </div>

                        <button
                            type="button"
                            className={`add-to-cart-btn ${addedToCart ? "added" : ""}`}
                            onClick={handleAddToCart}
                            disabled={outOfStock}
                        >
                            {outOfStock ? (
                                <span>Out of Stock</span>
                            ) : addedToCart ? (
                                <>
                                    <Check size={17} aria-hidden="true" />
                                    <span>Added to Bag</span>
                                </>
                            ) : (
                                <>
                                    <ShoppingBag size={17} aria-hidden="true" />
                                    <span>{alreadyInBag ? "Already in Bag" : "Add to Bag"}</span>
                                </>
                            )}
                        </button>

                        <button
                            type="button"
                            className={`watchlist-btn ${addedToWatchlist ? "active" : ""}`}
                            onClick={handleToggleWatchlist}
                            aria-label={addedToWatchlist ? "Remove from saved items" : "Save item"}
                            aria-pressed={addedToWatchlist}
                            title={addedToWatchlist ? "Saved" : "Save item"}
                        >
                            <Heart size={17} fill={addedToWatchlist ? "currentColor" : "none"} aria-hidden="true" />
                            <span className="watchlist-btn-text">{addedToWatchlist ? "Saved" : "Save"}</span>
                        </button>
                    </div>

                    {alreadyInBag && (
                        <div className="in-bag-helper">
                            <span>This item is in your shopping bag.</span>
                            <Link to="/cart">View Bag →</Link>
                        </div>
                    )}

                    <div className="product-detail-features">
                        <h3>LoyalKart Guarantees</h3>
                        <ul>
                            <li>
                                <ShieldCheck size={15} aria-hidden="true" />
                                <span>Quality-inspected before dispatch</span>
                            </li>
                            <li>
                                <Truck size={15} aria-hidden="true" />
                                <span>Tracked delivery to 50+ countries</span>
                            </li>
                            <li>
                                <RotateCcw size={15} aria-hidden="true" />
                                <span>Hassle-free 30-day return window</span>
                            </li>
                            <li>
                                <Check size={15} aria-hidden="true" />
                                <span>Encrypted checkout &amp; COD support</span>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>

            {relatedProducts.length > 0 && (
                <section className="related-products-section" aria-labelledby="related-heading">
                    <h2 id="related-heading" className="related-title">More in {product.category?.name || "this category"}</h2>
                    <div className="related-grid">
                        {relatedProducts.map((rp) => (
                            <ProductCard key={rp.id} product={rp} />
                        ))}
                    </div>
                </section>
            )}

            {otherProducts.length > 0 && (
                <section className="related-products-section" aria-labelledby="other-heading">
                    <h2 id="other-heading" className="related-title">You may also like</h2>
                    <div className="related-grid">
                        {otherProducts.map((op) => (
                            <ProductCard key={op.id} product={op} />
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}

export default ProductDetail;
